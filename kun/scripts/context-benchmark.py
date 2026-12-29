#!/usr/bin/env python3
"""Measure serialized requests from two real Kun workers against a scripted local model."""
import argparse
import http.server
import json
from pathlib import Path
import runpy
import tempfile
import threading

Worker = runpy.run_path(str(Path(__file__).with_name("legacy-compat-smoke.py")))["Worker"]


def run(executable, bounded, scenario):
    sizes, requests = [], []
    source = "0123456789abcdef" * 2048

    class Model(http.server.BaseHTTPRequestHandler):
        def do_POST(self):
            raw = self.rfile.read(int(self.headers["Content-Length"]))
            sizes.append(len(raw))
            requests.append(json.loads(raw))
            step = len(sizes)
            message = {"role": "assistant", "content": "done"}
            if scenario != "history" and (scenario == "loop" or step <= 3):
                message.update(content="", tool_calls=[{
                    "id": f"call-{step}", "type": "function",
                    "function": {"name": "read_file", "arguments": '{"path":"input.txt"}'},
                }])
            response = json.dumps({"choices": [{"message": message, "finish_reason": "stop"}]}).encode()
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(response)))
            self.end_headers()
            self.wfile.write(response)

        def log_message(self, *_):
            pass

    with tempfile.TemporaryDirectory() as tmp, http.server.ThreadingHTTPServer(("127.0.0.1", 0), Model) as server:
        workspace = Path(tmp) / "workspace"
        workspace.mkdir()
        (workspace / "input.txt").write_text(source, encoding="utf-8")
        worker = Worker(executable, Path(tmp) / "journal")
        threading.Thread(target=server.serve_forever, args=(0.02,), daemon=True).start()
        try:
            version = worker.call("hello")["engineVersion"]
            config = {"kind": "kun", "model": "fixture", "maxSteps": 8, "timeoutSeconds": 5,
                      "endpoint": f"http://127.0.0.1:{server.server_port}/v1"}
            if bounded:
                config.update(harness={"memory": "bounded-history-v1"},
                              budget={"maxRepeatedReads": 4, "maxContextBytes": 262144})
            turns = 10 if scenario == "history" else 1
            for turn in range(turns):
                prompt = f"Turn {turn} " + source if scenario == "history" else "Read input.txt"
                worker.call("start", {"config": config, "workspace": str(workspace),
                                      "sessionId": "context-test", "runId": f"run-{turn}",
                                      "approvalPolicy": "on-request", "input": prompt})
                state = worker.wait("failed" if scenario == "loop" else "completed")
                assert state["modules"]["memory"]["data"]["requestBytes"] == sizes[-1]
                if scenario == "history":
                    assert requests[-1]["messages"][-1]["content"] == prompt
            reason = state["budget"].get("stopReason")
            if scenario == "loop":
                assert (reason, len(sizes)) == (("repeated_reads", 4) if bounded else ("model_calls", 8))
            elif scenario == "history":
                assert len(sizes) == turns and (max(sizes) <= 262144) == bounded
            else:
                assert len(sizes) == 4 and state["budget"]["toolCalls"] == 3
                for n, request in enumerate(requests[1:], 1):
                    observations = [m for m in request["messages"] if m["role"] == "tool"]
                    assert len(observations) == n and observations[-1]["content"] == source
                    assert sum(m["content"] == source for m in observations) == (1 if bounded else n)
            return {"worker": version, "status": state["status"], "stopReason": reason,
                    "modelCalls": len(sizes), "requestBytes": sizes, "totalBytes": sum(sizes)}
        finally:
            server.shutdown()
            worker.close()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--old", type=Path, required=True)
    parser.add_argument("--new", type=Path, required=True)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    results = {}
    for scenario in ("threeReads", "loop", "history"):
        before = run(args.old.resolve(), False, scenario)
        legacy = run(args.new.resolve(), False, scenario)
        after = run(args.new.resolve(), True, scenario)
        assert before["requestBytes"] == legacy["requestBytes"]
        assert after["totalBytes"] < before["totalBytes"]
        results[scenario] = {"baseline": before, "newLegacyMode": legacy, "bounded": after,
                             "bytesReductionPercent": round(100 * (1 - after["totalBytes"] / before["totalBytes"]), 2)}
    report = json.dumps(results, indent=2) + "\n"
    if args.output:
        args.output.write_text(report, encoding="utf-8")
    print(report, end="")


if __name__ == "__main__":
    main()
