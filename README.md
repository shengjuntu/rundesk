RunDesk v0.91.0

# RunDesk

[简体中文](README.zh-CN.md) · [Documentation](docs/README.md)

**A debugging workbench, application connector, and research environment for Agent Harnesses.**

RunDesk makes agent execution observable and usable by applications. Choose Codex or Kun for each new conversation and application task. The dedicated Kun maintenance assistant handles repairs and trace questions. A shared web workbench and APIs expose tasks, progress, approvals, execution traces, and artifacts.

An **Agent Harness** is the runtime around a model: it manages context, the execution loop, tools, and runtime state. RunDesk connects applications and developers to that runtime. Skills, plugins, MCP services, and execution environments can be combined for each use case without imposing a fixed workflow.

Persistent research bots can own a mission and follow-up questions across application sessions. [Bot setup and protocol](docs/BOTS.md)

Open **Trace → Artifact history** to inspect [output versions and their sources](docs/TRACE.md#trace-artifacts). A step is verified only when a unique write in the same run matches the output path and content digest. An output can still appear without a patch. In `--demo` mode, send `制品追踪` to see both cases.

Open **Trace → Conversation trace** to filter the [activity feed](docs/TRACE.md#activity-stream). Expand a group of consecutive successful calls to inspect each result. **Command terminal** shows saved Codex and Kun Bash output, exit codes and source events. It is read-only. In `--demo` mode, send `活动流` to try the full example.

Open **Trace → Timeline** in a conversation to find slow calls, gaps and missing results. Inspect a span to reach the step, source events or the corresponding Kun snapshot. See the [timeline guide](docs/TRACE.md#trace-timeline).

Open [Execution topology](docs/COLLABORATION.md#execution-topology) on the collaboration board to inspect critical paths, overlap and queue delays. Use [Thread topology](docs/TRACE.md#thread-topology) in a Codex session to inspect spawn relationships and jump to a wait call, including during playback.

Open **Trace → Agent collaboration → Play back** to step through a Codex run. Each frame shows only the evidence available at that event. You can also replay saved scheduler states in the cross-session task tree. The separate collaboration page links work across sessions by recorded task IDs. See the [collaboration guide](docs/TRACE.md#trace-agents).

Use **Trace → File changes** to follow edits by path, compare patches, and jump to the corresponding timeline activity or source event. See [file history](docs/TRACE.md#trace-files).

## Three missions

### 1. Debug agents being deployed in real applications

This is RunDesk's starting point. Engineers bringing agents into enterprise applications need to see what their agents actually did, where a task stalled, and why it failed.

RunDesk brings user requests, model interactions, tool calls, approvals, errors, and artifacts into one debugging workbench. Developers can inspect recorded behavior and execution traces, follow the evidence, and diagnose problems. Both Codex and Kun have trace inspection; Kun additionally exposes internal state, stepping, breakpoints, checkpoints, and runtime forks. Capabilities remain explicit for each backend.

Start with [trace debugging](docs/TRACE.md#debug-overview), the [trace reader](docs/TRACE.md#trace-reader), and [backend capabilities](docs/BACKENDS.md).

### 2. Connect focused applications to Agent Harnesses

Application developers should be able to concentrate on their own domain—news research, media production, people search, or another focused product—while RunDesk handles the connection to the agent runtime.

The intended application contract is simple: **submit a task → track its progress → retrieve its artifacts**. RunDesk supplies scoped application credentials, sessions, a durable queue, events, approvals, cancellation, and artifact access. Applications still own their business data, domain services, user experience, and acceptance of results.

**Runtime Presets** lower the setup burden by giving an application a prepared, reusable runtime binding. The goal is to assemble the needed Skills, plugins, MCP services, and tools in advance. In this version, named presets bind administrator-approved Codex Docker instances and workspaces; build recipes and configuration prepare the tools, Skills, and MCP integrations. Native plugin support currently covers inspection and observed component origins; stable native install/uninstall is not implemented. Registering a preset alone does not build an image, install a plugin, or authenticate a model account.

Start with the [application API](docs/API-V1.md), [runtime presets](docs/APPLICATION-RUNTIME-PRESETS.md), [build recipes](recipes/README.md), and [build center](docs/BUILD-CENTER.md#build-workbench).

### 3. Provide an experimental environment for Harness researchers

Harness developers and researchers need a place to test execution strategies, inspect their effects, and compare results against recorded evidence.

RunDesk's Kun integration supports module-state inspection and loop-policy selection. Research APIs retain offline record experiments, Hybrid/Live forks, fixed task sets, and comparative evaluation; validated traces can become candidate reusable tool flows. These remain primarily Kun-specific research capabilities, with business effects still requiring validation. RunDesk does not yet expose a dynamically loadable SDK for arbitrary Harness modules.

Start with [Harness controls](docs/KUN-HARNESS.md). The [runtime fork](docs/KUN-FORKS.md#runtime-forks) and [repeated comparison](docs/KUN-EVALUATION.md#repeated-benchmarks) documents describe retained research APIs and historical workflows, not current navigation entries.

## Conversations and production environments

Open a workspace, start a new conversation and choose an engine next to the title. Choose **New Kun instance** to configure a Chat Completions endpoint and model. Existing conversations retain their original engine. Applications use their authorized runtime presets. Build Center manages recipes, images and reusable production environments. Model, Skills, MCP and plugin settings apply to the environment and workspace shown in the editor.

An execution instance still has a persistent ID for authorization, configuration and audit. Users can start everyday conversations directly from their workspace. See the [storage contract](docs/STORAGE.md) and [WebUI guide](docs/WEBUI.md).

Administrators can use the [Skill center](docs/SKILL-CENTER.md) to search ClawHub, SkillsMP, skills.sh and GitHub, retrieve fixed source content, inspect complete file lists and static reports, and install reviewed Skills into a workspace or runtime environment. Search and the built-in inspection run in Go; an external SkillSpector CLI is optional. Findings and incomplete checks require an explicit acknowledgment and review reason before installation.

## Current source version

**RunDesk 0.91.0 · bundled Kun 0.19.0 · worker protocol 16**

Choose direct execution, planning, or bounded plan revisions in the Kun instance editor. Administrators can use Tasks → Engine evaluation to compare Kun and Codex against the same cases in fresh workspaces. See the [evaluation guide](docs/ENGINE-COMPARISON.md).

New Kun instances created in the web UI limit model requests to 256 KiB and stop after four identical consecutive single reads. Existing instances keep their current behavior. See the [engine review and reproducible measurements](docs/KUN-ENGINE-REVIEW.md).

The [Kun engine](kun/README.md) now builds from this repository. RunDesk owns the queue, permissions and event history. Each loaded Kun session uses a separate worker with its own execution journal. Both modules use [one SDK](kun/sdk). See [runtime architecture](docs/ARCHITECTURE.md#kun-runtime).

Version 0.86.0 adds [trace diagnostics](docs/TRACE.md#trace-diagnosis). Choose a run under **Trace → Diagnostics** to inspect failure evidence, timing overlap and suggested checks. Reports use recorded events only. Preparing a follow-up does not send it. Generate an offline walkthrough with Go and Node.js using `node scripts/trace-diagnosis-demo.cjs > diagnosis.html`.

Version 0.85.0 adds [live following and history](docs/TRACE.md#trace-live). Open a running session’s trace, pause to inspect evidence and resume to catch up. The history picker reconstructs the journal through a chosen host event. Generate an offline walkthrough with `node scripts/trace-files-demo.cjs --live > demo.html`.

Version 0.75.1 fixes local Docker base references for BuildKit: verified content-named local tags are passed to `FROM`, while frozen records and cache identities keep the actual image IDs. Upgrade the host and retry failed builds; see [upgrading](docs/UPGRADING.md).

Version 0.75.0 adds local ZIP/directory acquisition and independent snapshots from installed Skills. Explicit environment self-diagnostics check known tool versions and controlled canaries, while preserving unknown model/authentication status. See [Skill Center](docs/SKILL-CENTER.md).

Version 0.74.0 adds [Skill-Up effect checks](docs/SKILL-CHECKS.md): validate and execute suites in explicitly selected Docker environments, inspect per-case outcomes, import clearly labeled external reports and compare versions. Networking and execution require explicit choices; the host never substitutes for an unavailable container.

Version 0.73.0 adds the administrator Skill center described above. Its source snapshots bind retrieved content, inspection reports and installation receipts; historical session Skill content snapshots and runtime protection remain outside this change. Version 0.73.1 also verifies the adapter with the real NVIDIA SkillSpector 2.13.4 static CLI, checks coverage against the acquired directory, and preserves separate Go/NVIDIA reports and active scan recovery. LLM analysis and target Windows execution are not covered by that verification.

Version 0.72.0 records the configuration declarations and execution identity at admission and ties generated file records to their producing run when evidence is available. Inspect a selected run in the trace view to see what RunDesk recorded at that time. Existing workspaces, session IDs, native histories and application preset bindings remain available. The [upgrade guide](docs/UPGRADING.md) explains compatibility with older records.

The 0.67.1 video-build temporary-space fix remains: verification uses a 2 GiB `/tmp` allowance while preserving the upstream doctor checks. The user's same-image result and this release's checks are recorded separately in [validation](docs/VALIDATION.md#video-build-tmpfs-investigation-2026-11-08). An image must still pass verification before it is marked ready.

Version 0.67.0 introduced the consolidated guides and test suites and explicit shared recipe inputs through `sharedFiles`. Exported contexts contain ordinary files and remain independently buildable; local recipe files can override shared targets. Generated QA results stay under `build/qa/`, and earlier raw evidence remains in the preserved 0.65.0 source package.

`recipes/` is the single editable recipe source. Shared tools, Skills and reviewed local dependencies live under `recipes/common/`; each recipe declares the files it uses. Missing declared sources fail explicitly, while generic templates remain self-contained. Production readers live under `internal/`, application clients under `clients/python/`, and service files under `deploy/systemd/`. Build snapshots generate their own lock files. Reviewed local Agent-Reach sources and the wheel packaging fix remain in news2douyin and people-search 1.1.2; other dependencies still require their download channels. Use the [recipe CLI](recipes/README.md) and [deployment instructions](docs/SETUP.md).

New installations use a three-step guide: **find and configure LLM → configure and install Codex → prepare Docker environments**. Docker is optional and setup can be reopened from **Environment setup**. Downloading a ready image, building locally and checking an existing image are distinct choices. A preparation task keeps its failure, Kun repair, candidate builds and verification together; repair completion alone does not prove an image is verified.

A dedicated Kun instance handles installation, recipe repair and read-only trace questions. Skill extraction and MCP optimization remain future work. Workspaces organize conversations. New conversations start with the default instance unless you select another one. Applications may bind several approved environments and create isolated project workspaces. See [WebUI](docs/WEBUI.md), [internal maintenance](docs/MAINTENANCE.md) and [application presets](docs/APPLICATION-RUNTIME-PRESETS.md).

Build Center connects **recipe → image → production environment**. Dockerfiles and source lists are editable files, with international and China mirror groups covering pip, conda, npm, Docker, APT, YUM/DNF, Hugging Face and GitHub; each recipe must declare the arguments it supports. Builds freeze their inputs and can reuse matching managed Codex runtimes. Codex provider settings are separate from Kun model discovery and apply to the selected Agent/workspace environment. See [Build Center](docs/BUILD-CENTER.md#build-workbench), [build sources](docs/BUILD-SOURCES.md) and [model providers](docs/CODEX-PROVIDERS.md).

Publishers can distribute fixed image digests after matching offline and smoke checks. **The bundled public-image catalog is empty until real images are published**; no official image namespace or anonymous-download acceptance is implied. See [image distribution](docs/IMAGE-DISTRIBUTION.md).

Two API entry points share the same task core:

| Entry point | Purpose |
| --- | --- |
| **RDCA v1** — `/api/v1` | Application and management API; machine-readable contract at `/api/v1/openapi.json` |
| **UHP** — `/v1` | Additional interface targeting protocol `2026-10-19`, with [documented limits](docs/UHP.md) and no full conformance claim |

RunDesk runs independently of HarnessRouter. Unsupported UHP step/token budgets remain disclosed. Current behavior, execution boundaries and recipe component versions are maintained in [status](docs/STATUS.md), [architecture](docs/ARCHITECTURE.md) and the [profile documentation](recipes/README.md).

## Quick start

Linux and Windows packages include RunDesk, Kun, `recipes/`, `config/` and a launcher. Starting the packaged programs requires no Go, Python, Node.js or npm installation.

On Linux, extract the package and run:

```bash
chmod +x ./start-rundesk.sh ./rundesk ./kun
./start-rundesk.sh
```

On Windows, extract the package and double-click `start-rundesk.cmd`. Open <http://127.0.0.1:3210>; a new installation starts with the three-step wizard. Reopen it later from the gear button labeled “Environment check” at the bottom of the navigation rail. Use an existing local model service or enter a remote endpoint. Docker Engine is optional and must be installed separately when you want to pull, build, check or run images.

### Build from source

Use **Go 1.25.12** or a compatible newer toolchain. The WebUI is embedded; no frontend build is required.

```bash
make build
./bin/rundesk --check-kun
./bin/rundesk --data ./data
```

Use `make package PACKAGE_DIR=../rundesk-portable` for both executables and the required resources. Use `make package-windows` to cross-build and stage Windows amd64. For a host-only deployment, use `make package-host`. Keep `recipes/` and `config/` beside RunDesk.

Open <http://127.0.0.1:3210> to initialize the installation. Discovery checks the machine running RunDesk, which may be a remote server. You can enter a model endpoint manually and skip Codex or Docker when they are not needed yet. To explore the interface without real model calls:

```bash
./bin/rundesk --data ./demo-data --demo
```

The default worker is next to the host. A saved executable path takes precedence. An explicit override has the highest priority, for example

```bash
./bin/rundesk --data ./data --kun /absolute/path/to/kun/bin/kun
```

The preflight command checks the adjacent binary or the explicit `--kun` path without opening a RunDesk database. In setup, **Check active worker** verifies the effective server selection, including any saved path. A successful handshake only confirms protocol compatibility. Configure the model and run the inference and tool-call checks separately.

Kun uses a tool-capable Chat Completions service; Codex uses its native provider and authentication configuration. Use **Applications → Settings** to add a dedicated local Kun preset to an existing application. Choose it under **Tasks → New task**, or authorize the preset for an application key. See the [engine selection guide](docs/AGENT-ENGINES.md). See [setup and deployment](docs/SETUP.md) for Windows, Docker, and optional Codex installation.

## Choose your path

| Audience | Documentation |
| --- | --- |
| Agent deployment engineers | [Debugging](docs/TRACE.md#debug-overview) · [Observation and capture](docs/UNIFIED_DEBUGGING.md) · [Read-only debug API/MCP](docs/DEBUG-SERVICE.md) |
| Application developers | [Connect an application](docs/APPLICATION-CONNECT.md) · [API](docs/API-V1.md) · [Presets](docs/APPLICATION-RUNTIME-PRESETS.md) · [Python example](clients/python/application_quickstart.py) |
| Harness developers and researchers | [Kun integration](docs/KUN.md) · [Harness controls](docs/KUN-HARNESS.md) · [Research APIs and historical workflows](docs/README.md#3-harness-开发与研究--harness-research) |
| Maintainers and operators | [Architecture](docs/ARCHITECTURE.md) · [Skill center](docs/SKILL-CENTER.md) · [Build center](docs/BUILD-CENTER.md#build-workbench) · [Download sources](docs/BUILD-SOURCES.md) · [Upgrading](docs/UPGRADING.md) · [Security](SECURITY.md) |

`make test-kun` checks the engine, SDK, subprocess handshake and focused integration tests. `make test` includes the full host suite. `make check` adds race checks and `go vet`. See [validation](docs/VALIDATION.md).

## Execution boundaries

- Codex HTTP observation is off by default and enabled per session. `--observe-http=true` changes the default for new Codex sessions; it does not overwrite saved settings. Capture covers only traffic routed through the configured proxy and reports incomplete evidence explicitly.
- Managed Docker environments currently support Codex. Kun Bash is opt-in host execution; file-tool path limits are not an OS sandbox. Kun container hosting remains pending.
- A completed task, a successful tool call, and an accepted business outcome are separate facts. Unknown side effects are not silently replayed. Recorded evidence does not reveal unexposed model reasoning.
- Native plugin installation, arbitrary backend modules, and full UHP conformance are not implied by the three missions. See [status](docs/STATUS.md) for implemented capabilities and remaining work.

## Acknowledgements and license

Thanks to [MichaelKinsy/PiG](https://github.com/MichaelKinsy/PiG), Michael Kinsy and contributors, Mario Zechner / Pi, and [HarnessRouter](https://github.com/HarnessRouter/harnessrouter). The Kun module retains selectively incorporated PiG SSE code and its original MIT notices; HarnessRouter/UHP informs the application/backend boundary. [Upstream provenance](docs/UPSTREAM.md) distinguishes incorporated code from design references.

[License](LICENSE) · [Third-party notices](THIRD_PARTY_NOTICES.md) · [License texts](LICENSES)
