#!/usr/bin/env python3
"""Run local Kun checks with durable logs and atomic, per-step receipts.

Requires Python 3, the Go version from go.mod, Node, and a C compiler for race.
Builds the RunDesk host and Kun. Pass --kun to test a specific external worker.
No remote model credentials are required; HTTP uses the local model fixture.
"""
import argparse
import datetime
import hashlib
import json
import os
from pathlib import Path
import re
import shutil
import signal
import subprocess
import sys
import time

ROOT = Path(__file__).resolve().parents[1]
UI = ["kun-inspect-test.cjs", "kun-panels-test.cjs", "kun-hybrid-ui-test.cjs",
      "kun-harness-test.cjs", "kun-live-ui-test.cjs", "kun-compare-test.cjs",
      "kun-evaluation-test.cjs", "kun-k4-ui-test.cjs", "setup-runtime-test.cjs"]


def now():
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--go", default="go", help="Go executable or absolute path")
    parser.add_argument("--kun", default=os.environ.get("RUNDESK_TEST_KUN", ""),
                        help="optional worker override (or RUNDESK_TEST_KUN)")
    parser.add_argument("--output", default="build/validation/kun", help="new output directory (never overwrite an existing run)")
    parser.add_argument("--checks", default="build,engine,go-test,go-vet,go-race,sdk-test,sdk-vet,windows,syntax,ui,http")
    args = parser.parse_args()
    go = shutil.which(args.go)
    if not go:
        parser.error("Go not found; install the go.mod version or pass --go /path/to/go")
    version = re.search(r'const Version = "([^"]+)"', (ROOT / "internal/app/api_v1.go").read_text()).group(1)
    checks = args.checks.split(",")
    known = ["build", "engine", "go-test", "go-vet", "go-race", "sdk-test", "sdk-vet", "windows", "syntax", "ui", "http"]
    if not checks or any(c not in known for c in checks) or len(checks) != len(set(checks)):
        parser.error("--checks must contain unique names from " + ",".join(known))
    if "http" in checks and "build" not in checks:
        parser.error("http requires build in this run so stale binaries cannot pass")
    external = None
    if args.kun:
        candidate = Path(args.kun).expanduser().resolve()
        if not candidate.is_file() or not os.access(candidate, os.X_OK):
            parser.error("--kun must select an existing executable")
        try:
            engine_version = subprocess.check_output([str(candidate), "--version"], text=True,
                                                     stderr=subprocess.STDOUT, timeout=5).strip()
        except (OSError, subprocess.SubprocessError) as error:
            parser.error("external Kun --version failed: " + str(error))
        external = {"path": str(candidate), "sha256": hashlib.sha256(candidate.read_bytes()).hexdigest(),
                    "versionOutput": engine_version}
    bundled = ROOT / "bin" / ("kun.exe" if os.name == "nt" else "kun")
    worker = Path(external["path"]) if external else bundled
    if "build" not in checks and any(c in checks for c in ("go-test", "go-race")) and not worker.is_file():
        parser.error("integration checks need build, an existing bin/kun or --kun")
    host_binary = ROOT / "bin" / ("rundesk.exe" if os.name == "nt" else "rundesk")
    if "build" not in checks:
        host_binary = Path(os.environ.get("RUNDESK_TEST_HOST", str(host_binary))).expanduser().resolve()
        if any(c in checks for c in ("go-test", "go-race")) and not host_binary.is_file():
            parser.error("host integration checks need build in this run, or an existing RUNDESK_TEST_HOST")
    output = Path(args.output).resolve()
    output.mkdir(parents=True, exist_ok=False)
    env = os.environ.copy()
    env.setdefault("GOMAXPROCS", "4")
    env["RUNDESK_TEST_HOST"] = str(host_binary)
    env["RUNDESK_TEST_KUN"] = str(worker)
    sources = sorted([ROOT / "go.mod", ROOT / "go.sum", ROOT / "Makefile"] +
                     [p for folder in ("cmd", "internal", "scripts", "kun") for p in (ROOT / folder).rglob("*")
                      if p.is_file() and "__pycache__" not in p.parts and "bin" not in p.relative_to(ROOT).parts])
    fingerprint = hashlib.sha256()
    for p in sources:
        fingerprint.update(p.relative_to(ROOT).as_posix().encode() + b"\0" + p.read_bytes() + b"\0")
    report = {"version": version, "startedAt": now(), "status": "running", "passed": False,
              "sourceSHA256": fingerprint.hexdigest(), "selectedChecks": checks, "externalKun": external,
              "goVersion": subprocess.check_output([go, "version"], text=True).strip(), "checks": []}

    def save():
        temporary = output / "summary.json.tmp"
        temporary.write_text(json.dumps(report, indent=2, ensure_ascii=False) + "\n")
        temporary.replace(output / "summary.json")

    def run(name, commands, timeout, extra_env=None):
        record = {"name": name, "status": "running", "startedAt": now(), "log": name + ".log"}
        report["checks"].append(record)
        save()
        print(name + ": running", flush=True)
        started = time.monotonic()
        child = None
        try:
            with (output / record["log"]).open("w") as log:
                for command in commands:
                    log.write("$ " + json.dumps(command, ensure_ascii=False) + "\n")
                    log.flush()
                    child = subprocess.Popen(command, cwd=ROOT, env={**env, **(extra_env or {})},
                                             stdout=log, stderr=subprocess.STDOUT,
                                             start_new_session=(os.name != "nt"))
                    code = child.wait(timeout=timeout)
                    if code:
                        record.update(status="failed", exitCode=code)
                        break
                else:
                    record.update(status="passed", exitCode=0)
        except (subprocess.TimeoutExpired, KeyboardInterrupt) as error:
            if child and child.poll() is None:
                if os.name != "nt":
                    os.killpg(child.pid, signal.SIGKILL)
                else:
                    child.kill()
                child.wait()
            record["status"] = "interrupted" if isinstance(error, KeyboardInterrupt) else "timed_out"
            if isinstance(error, KeyboardInterrupt):
                raise
        except OSError as error:
            record.update(status="failed", error=str(error))
        finally:
            record.update(finishedAt=now(), durationSeconds=round(time.monotonic() - started, 3))
            save()
            print(name + ": " + record["status"], flush=True)

    commands = {
        "go-test": ([[go, "test", "./...", "-count=1", "-timeout=300s"]], 420, {}),
        "go-vet": ([[go, "vet", "./..."]], 180, {}),
        "go-race": ([[go, "test", "-race", "./internal/app", "./internal/store", "-run", "TestSetup|TestKunEvaluation|TestKunCompar|TestKunHypothesis|TestKunTaskSet|TestKunCase|TestKunBenchmark|TestKunSkill|TestKunArtifact|TestKunFixture|TestBash|TestCoding|TestFast", "-count=1", "-timeout=180s"]], 300, {}),
        "sdk-test": ([[go, "-C", "kun/sdk", "test", "./...", "-count=1", "-timeout=180s"]], 240, {}),
        "sdk-vet": ([[go, "-C", "kun/sdk", "vet", "./..."]], 180, {}),
        "engine": ([[go, "-C", "kun", "test", "./...", "-count=1"], [go, "-C", "kun", "vet", "./..."]], 240, {}),
        "build": ([[go, "build", "-buildvcs=false", "-trimpath", "-o", str(host_binary), "./cmd/rundesk"],
                   [go, "-C", "kun", "build", "-buildvcs=false", "-trimpath", "-o", str(bundled), "./cmd/kun"],
                   [str(host_binary), "--check-kun"]] +
                   ([[str(host_binary), "--check-kun", "--kun", str(worker)]] if external else []), 240, {"CGO_ENABLED": "0"}),
        "windows": ([[go, "build", "-buildvcs=false", "-trimpath", "-o", "bin/windows-amd64/rundesk.exe", "./cmd/rundesk"],
                     [go, "-C", "kun", "build", "-buildvcs=false", "-trimpath", "-o", "../bin/windows-amd64/kun.exe", "./cmd/kun"]],
                    240, {"GOOS": "windows", "GOARCH": "amd64", "CGO_ENABLED": "0"}),
        "syntax": ([["node", "--check", str(p.relative_to(ROOT))] for folder in ("internal/web", "scripts") for p in sorted((ROOT / folder).rglob("*")) if p.suffix in (".js", ".cjs")], 30, {}),
        "ui": ([["node", "scripts/" + script] for script in UI], 60, {}),
        # Current host policy admits Kun through maintenance and diagnostics.
        # Older daily-Kun HTTP fixtures remain for historical versions only.
        "http": ([["node", "scripts/kun-bundled-host-test.cjs", str(host_binary)],
                  [go, "test", "./internal/app", "-run", "Test(BundledKun|KunDiagnosisFailedStepCitation|KunDiagnosticSourceRemainsPausedAndFrozen|SetupRepairRealKunManagedInstallAndExperience|BuildAssistantRealKunRepairPackImportBuildAndEvidence|KunMCPWorkerApprovalScopesAndFrozenConfig)", "-count=1"]], 180, {}),
    }
    save()
    try:
        for name in known:
            if name not in checks:
                continue
            if name in ("go-test", "go-race", "http") and "build" in checks and not any(r["name"] == "build" and r["status"] == "passed" for r in report["checks"]):
                report["checks"].append({"name": name, "status": "blocked", "reason": "host build did not pass"})
                save()
                continue
            run(name, *commands[name])
            if name == "build" and report["checks"][-1]["status"] == "passed":
                report["bundledKun"] = {"path": str(bundled), "sha256": hashlib.sha256(bundled.read_bytes()).hexdigest()}
    except KeyboardInterrupt:
        report["status"] = "interrupted"
    finally:
        report["passed"] = len(report["checks"]) == len(checks) and all(r["status"] == "passed" for r in report["checks"])
        if report["status"] != "interrupted":
            report["status"] = "passed" if report["passed"] else "failed"
        report["finishedAt"] = now()
        save()
    print(str(output / "summary.json"), flush=True)
    return 0 if report["passed"] else 1


if __name__ == "__main__":
    sys.exit(main())
