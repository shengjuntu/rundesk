RunDesk v0.92.1 · documentation consolidation

# RunDesk

[简体中文](README.zh-CN.md) · [Documentation](docs/README.md)

**A control plane and debugging workbench for agent applications.**

RunDesk connects an application to an agent runtime, keeps task execution durable, and makes the evidence inspectable. It currently integrates Codex and Kun as separate runtimes. The platform records tasks, sessions, approvals, tool activity, files, artifacts, and execution traces without pretending that missing evidence is complete.

The documentation-only consolidation release is **v0.92.1**. The runtime, API contract, worker protocol, and executables remain **RunDesk 0.92.0 · Kun 0.19.0 · worker protocol 16**.

## What RunDesk does

- **Run agent work** through a selected Codex or Kun instance.
- **Connect applications** through a task API with scoped credentials, queues, workspaces, approvals, progress, and artifact access.
- **Debug execution** through timelines, activity streams, command output, file history, artifact provenance, live history, collaboration playback, and read-only diagnosis.
- **Keep engine boundaries explicit** so a successful task, a successful tool call, and an accepted business result remain separate facts.

## Core architecture

```mermaid
flowchart TD
    A["Application or WebUI"] --> B["RunDesk control plane"]
    B --> C["Tasks, permissions, resources, queue"]
    C --> D["Codex adapter"]
    C --> E["Kun worker"]
    B --> F["Trace and evidence"]
```

RunDesk owns authorization, task admission, queue state, resource bindings, host events, and trace queries. Codex and Kun own their native execution loops. Kun runs in a separate process and communicates through `kun/sdk` and JSONL worker protocol 16. The host and worker journals are intentionally separate, so uncertain outcomes remain visible during recovery.

See the [system architecture](docs/ARCHITECTURE.md) and [storage contract](docs/STORAGE.md).

## Codex and Kun

Each conversation and application task uses one selected runtime. The runtime is fixed after execution starts. Capabilities come from the selected instance and environment.

| Capability | Codex | Kun 0.19.0 |
| --- | --- | --- |
| Daily conversations and application tasks | Supported | Supported |
| Local execution | Supported | Supported |
| Managed Docker environments | Supported | Not implemented |
| Model configuration | Native Codex provider and authentication | OpenAI-compatible Chat Completions with tools |
| Trace and evidence | Native events and optional HTTP observation | Native worker events, snapshots, checkpoints, and advanced panels |
| Single-step, breakpoints, forks | Not exposed by RunDesk | Supported for eligible runs |
| File tools | Native Codex tools | Read, write, exact edit, list, grep, find, optional Bash |
| Host Bash | Depends on the Codex environment | Explicit opt-in with host-account permissions |
| Image input | Depends on the Codex configuration | Not currently supported |

Kun is a local tool-loop runtime with strong inspection and research controls. It does not yet provide full execution parity with Codex. See the [engine guide](docs/AGENT-ENGINES.md) and [backend boundaries](docs/BACKENDS.md).

## Trace and evidence

The shared workbench is the main RunDesk experience.

- **Timeline** locates slow calls, gaps, overlap, and missing results.
- **Activity stream and command terminal** show grouped operations, saved output, exit codes, and source events.
- **File changes and artifact history** connect writes to the run that produced them and keep ambiguous evidence marked as unconfirmed.
- **Live history and playback** let you pause, inspect a fixed event range, and return to later events.
- **Collaboration views** show recorded thread relationships, task dependencies, waits, and replayable scheduler states.
- **Diagnosis** summarizes recorded failures, timing, evidence links, and follow-up checks without exposing hidden model reasoning.

Start with the [trace guide](docs/TRACE.md#debug-overview).

## Application integration

The application contract is intentionally small.

1. Register an application and receive scoped credentials.
2. Select an administrator-approved runtime preset or instance.
3. Submit a task with an idempotency key.
4. Poll progress or subscribe through the documented interface.
5. Read the recorded result and retrieve artifacts.

Applications keep ownership of business data, domain tools, user experience, and business acceptance. RunDesk keeps ownership of execution lifecycle, authorization, evidence, and artifact access.

Use [RDCA v1](docs/API-V1.md), [application connection](docs/APPLICATION-CONNECT.md), and the [Python client](clients/python/application_quickstart.py). The `/api/v1` contract is the primary RunDesk API. The `/v1` UHP entry is an experimental compatibility surface with documented gaps and no full-conformance claim.

## Quick start

### Portable package

Linux and Windows packages include RunDesk, Kun, resources, and launchers. No Go, Python, Node.js, or npm installation is required.

On Linux:

```bash
chmod +x ./start-rundesk.sh ./rundesk ./kun
./start-rundesk.sh
```

On Windows, run `start-rundesk.cmd`. Open `http://127.0.0.1:3210` and follow the setup wizard. Docker is optional. Kun needs an OpenAI-compatible Chat Completions service that supports tool calls.

### Build from source

Use Go 1.25.12 or a compatible newer toolchain.

```bash
make build
./bin/rundesk --check-kun
./bin/rundesk --data ./data
```

Run the interface without real model calls with:

```bash
./bin/rundesk --data ./demo-data --demo
```

See [setup and deployment](docs/SETUP.md) for Windows, remote listening, model discovery, Docker, and worker path selection.

## Security and current limits

- Kun file tools enforce workspace-relative paths. Kun Bash is host execution and is disabled by default. File-tool restrictions do not create an operating-system sandbox.
- HTTP observation is disabled by default and only records traffic that passes through the configured proxy.
- A completed task is not a business acceptance result. Missing evidence remains unknown.
- Kun managed Docker hosting, interactive Bash, arbitrary dynamic backend plugins, and full UHP conformance are not implemented.
- Build Center, Skill Center, image distribution, and research APIs are extensions around the core control plane. Their checks do not prove model quality or business-task success.

Read the current [capabilities and limits](docs/STATUS.md), [validation scope](docs/VALIDATION.md), and [security policy](SECURITY.md).

## Documentation map

| Audience | Start here |
| --- | --- |
| Deployment and agent debugging | [Trace guide](docs/TRACE.md) · [Setup](docs/SETUP.md) · [Architecture](docs/ARCHITECTURE.md) |
| Application developers | [RDCA API](docs/API-V1.md) · [Application connection](docs/APPLICATION-CONNECT.md) · [Runtime presets](docs/APPLICATION-RUNTIME-PRESETS.md) |
| Kun and Harness work | [Kun guide](docs/KUN.md) · [Harness controls](docs/KUN-HARNESS.md) · [Evaluation](docs/KUN-EVALUATION.md) |
| Build and Skill operations | [Build Center](docs/BUILD-CENTER.md) · [Skill Center](docs/SKILL-CENTER.md) · [Upgrading](docs/UPGRADING.md) |

## License

[License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [Upstream provenance](docs/UPSTREAM.md)
