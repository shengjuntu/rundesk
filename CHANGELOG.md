# Changelog

## v0.92.1 — documentation consolidation

- Rewrote the English and Chinese README around the control plane, trace and evidence model, application integration, and explicit Codex/Kun boundaries.
- Unified current documentation references to RunDesk 0.92.0, Kun 0.19.0, and worker protocol 16.
- Added the core architecture diagram and the Codex/Kun capability matrix.
- Runtime code, API contracts, worker protocol, and executables are unchanged.

## v0.92.0

- 30 项引擎评测改为逐案例、可恢复的完整批次执行。
- Kun 增加小型 Qwen 的紧凑工具目录、精确输出提示、只读工具参数修复和内容工具调用兼容。
- 评测报告保留单项超时和失败，不再因为一个案例中断整个批次。
- 发布 30 项固定引擎评测基准，支持从界面载入并保存不可变任务集。
- 任务集上限从 20 提升到 30，OpenAPI、校验和浏览器编辑器保持一致。
- Kun 对 Qwen3 本地 Chat Completions 显式关闭思维模式，减少空完成失败。
- 评测文档区分规划执行、直接执行和真实模型环境。

## 0.90.0 — 2026-12-29

- Added optional adaptive planning to Kun 0.19.0. Read failures and steering can trigger bounded plan revisions in ordinary runs. Exposed plan revisions, evidence and acceptance checks in the debugger.
- Added administrator-managed paired evaluation for ordinary local Kun and Codex instances. Both run immutable cases in separate workspaces with the same reply and file rules.
- Added browser coverage with real worker processes and loopback model fixtures. Shared the bounded file evaluator through the SDK. Kept protocol 16.

## 0.89.0 — 2026-12-29

- Added bounded model requests and a consecutive identical read guard for ordinary runs in Kun and SDK 0.18.0. Retained protocol 16 and the legacy defaults for existing configurations.
- Added controls to the conversation and application forms, capability checks for external workers and read metrics in the debugger.
- Preserved prior checkpoint inspection and fork selection. Added a reproducible script comparing serialized requests with Kun 0.17.0.

## 0.88.0 — 2026-12-29

- Enabled Codex and Kun in ordinary workspaces, queued tasks and authorized application bindings. Added a new-conversation picker, local Kun editor, dedicated application presets and project workspaces.
- Exposed the selected runtime in tasks and application runtime snapshots. Added an optional `runtimeKind` assertion for session and task creation. Reject stale or mismatched bindings.
- Kept `setup-kun`, repair workspaces, trace questions and research sessions separate. Preserved engine identity on continuation. The latest turn stays expanded unless the reader folds it.
- Tested the bundled worker through the browser with a loopback Chat Completions fixture. Kun stays at 0.17.0, protocol 16.

## 0.87.0 — 2026-12-29

- Added the Kun 0.17.0 worker source under `kun/`. The host and worker now build from the same checkout and share `kun/sdk`. Protocol 16 and existing session storage are unchanged.
- Made dual-executable builds and portable packages the default. Preserved explicit external worker selection, standalone engine builds and host-only packaging.
- Added `--check-kun` and a setup check for the effective worker. The UI distinguishes executable discovery, protocol handshake and model readiness.
- Added integration tests for path selection, upgrades, isolated handshakes and a real worker using local model fixtures.

## 0.86.0 — 2026-12-29

- Added read-only diagnosis for a selected run and host event boundary, including command failures, approvals, agent reports, service responses and missing evidence.
- Showed the five longest measured steps, time without overlap, overlapping intervals and gaps. Linked findings to original events, steps, terminal, model requests and timeline.
- Added checks and verification guidance with an optional, unsent follow-up draft. The external Kun 0.17.0 worker and protocol 16 remain separate.
- Added `kind=diagnosis` and `debug_diagnosis`, an offline walkthrough and regression checks against an isolated host and external worker.

## 0.85.0 — 2026-12-29

- Added [live trace following](docs/TRACE.md#trace-live) to the existing inspector. Running sessions follow automatically. Opening evidence or paging freezes the view. A pending count tracks events from this session.
- Browse host history by time and event ID, including the empty snapshot. Resume to load the newest bounded activity or command page with the selected run filter.
- Reuse the session event stream with a polling fallback. Changes to the run, session and snapshot invalidate stale reads.
- Added read-only `checkpoints` queries and `debug_checkpoints` for exact session counts. Added `sort=latest` to transcript queries. No database or Kun protocol migration.

## 0.84.0 — 2026-12-29

- Added [artifact history](docs/TRACE.md#trace-artifacts) to the trace workbench. Inspect output changes, versions at the same path, removals and original event IDs. Browse current files separately.
- Recorded the manifest and its journal boundary in one transaction at run completion. Older manifests can use an explicit terminal record. Recovery scans carry no historical attribution.
- Linked matching recorded writes to activity, step, file change and timeline views. Unique content and path matches are required. Ambiguous writes remain unconfirmed.
- Added a read-only `artifacts` debug query and `debug_artifacts` MCP tool. Downloads with `sha256` use a verified temporary copy, preserving the existing file permissions.
- No database migration or changes to the external Kun worker protocol.

## 0.83.0 — 2026-12-29

- Reworked the [activity feed](docs/TRACE.md#activity-stream) with command, other tool and attention filters. Append up to five pages to inspect repetitions across page boundaries.
- Grouped consecutive, equivalent successful calls without changing source events or step identity. Each group shows the invocation count, cumulative recorded time and whether displayed results differ.
- Added a read-only command terminal for Codex and Kun Bash. Search, copy and inspect saved output, navigate to the exact activity, source event or timeline, and load retained long output on demand.
- Added optional `type=command` and `stepId` selectors to the transcript query. The database, external Kun version and worker protocol are unchanged.

## 0.82.0 — 2026-12-29

- Added [execution topology](docs/COLLABORATION.md#execution-topology) to the collaboration board. Inspect dependencies, equal critical paths, task slack, overlapping execution, queue delays and bottlenecks.
- Recorded scheduler prerequisites at delegation, P2P continuation and leader wake-up. Collaboration reads join retained local queue times without copying task inputs into the graph. The original task tree and scheduling rules stay unchanged.
- Added [thread topology](docs/TRACE.md#thread-topology) for Codex sessions and playback. Trace spawns and measured waits back to their source calls. The standalone demo now includes both graphs and duration charts.

## 0.81.0 — 2026-12-29

- Added [read-only session playback](docs/TRACE.md#trace-playback) with pause, variable speed, single steps, seeking and keyboard controls. Rewinding removes later reports, completion times and thread identities.
- Added [scheduler playback](docs/COLLABORATION.md#board-playback) to the collaboration tree. The host retains up to 256 observations, including a complete first checkpoint. Older boards without observations show creation order only.
- Preserved the original selection when leaving playback and stopped outgoing players during navigation. Added both examples to the offline browser demo.

## 0.80.0 — 2026-12-27

- Added an interactive [agent collaboration view](docs/TRACE.md#trace-agents) to the session workbench. Inspect thread delegations, waits, partial returns and failures at a fixed event cutoff. Jump to the timeline, step inspector and event evidence.
- Preserved bounded start and end observations for Codex collaboration items. Concurrent reports require distinct running threads in the same event.
- Added a [cross-session task tree](docs/COLLABORATION.md) with explicit P2P continuation links and local session trace navigation. Existing scheduling parents remain unchanged.
- Added a simulated collaboration turn to the Go demo host, a standalone browser example and regression tests. See [validation](docs/VALIDATION.md).

## 0.79.0 — 2026-12-27

- Added [file history](docs/TRACE.md#trace-files) to the workbench. Group Codex patches and Kun write or edit requests by recorded path within the current run. Switch between unified and side-by-side views.
- Link a file occurrence to the timeline, step inspector, source records and applicable Kun snapshots. Keep the same event cutoff. Incomplete previews can be expanded from retained source events on demand.
- Added a self-contained offline example and browser regression coverage. See [validation](docs/VALIDATION.md) for scope and remaining service checks.

## 0.78.0 — 2026-12-27

- Added an interactive [timeline](docs/TRACE.md#trace-timeline) to the shared Codex and Kun workbench. It separates worker, host and transport clocks and links spans or event gaps to their original evidence.
- Added per-run zoom, panning, attention filters, interval ranking, explicit partial coverage and on-demand step previews. Unpaired calls retain an unknown duration.
- Restored the embedded Kun debugger, including snapshot selection and live controls. Control actions check the target run and revision. Planning and execution calls at the same step retain separate evidence.
- This is a source update. See [validation scope](docs/VALIDATION.md) for the browser checks and remaining service-level checks.

## 0.77.0 — 2026-12-11

Bots can ask an application to check a named source, record the scope of the check, and investigate changes. The news2douyin 0.87.0 adapter exposes this in each opted-in focus. See the [Bot protocol](docs/BOTS.md).

## 0.76.0 — 2026-11-27

Persistent application bots own a mission, observation receipts, evidence-backed judgments and a multi-question agenda. A due expectation can reserve a new action in the host while its application is offline. News2douyin is the first sensor and research adapter. [Setup and protocol](docs/BOTS.md).

## 0.75.1 — 2026-11-12

Fix shared tool-base builds passing bare Docker content IDs to `RD_BASE_IMAGE`. Bind each verified frozen image ID to a content-named local tag, verify the tag resolves to that ID, and use the tag for `FROM` in root, intermediate, reused and final recipe builds. Explicit Codex `base` mode uses the same conversion. Frozen image IDs, cache keys, recipe inputs and historical build records retain their meaning.

The standalone Python recipe CLI follows the same local-reference contract. A missing fixed image ID fails locally rather than being sent to a registry as an image name. Existing offline and smoke checks remain required. See [build runtime](docs/BUILD-RUNTIME.md), [upgrading](docs/UPGRADING.md) and [validation](docs/VALIDATION.md).

## 0.75.0 — 2026-11-12

Acquire local ZIPs, browser-selected directories and installed Skills into fixed Skill Center snapshots before explicit installation or effect tests. Preserve complete relative paths and source provenance; existing installed content is read without being changed. Add explicit bounded environment self-diagnostics that distinguish missing commands, unsupported versions, failed protocols and unknown model readiness. Opening saved diagnostics does not start a probe.

See [Skill Center](docs/SKILL-CENTER.md) for local inputs, execution-bit limits, diagnostic setup and scope, and [validation](docs/VALIDATION.md) for actual checks.

## 0.74.0 — 2026-11-12

Add Skill-Up effect checks to the Skill Center: explicit container-only validation and execution, persistent task recovery/cancellation, bounded report ingestion, per-case outcomes and cross-version comparisons. Freeze source, evaluation-suite and image identities. Missing cases, changed inputs, unknown configurations and externally imported reports cannot silently pass regression gates. Existing security scanning remains a separate result.

Tests are never launched on the host as a fallback. Container execution requires a prepared Linux Docker environment and explicit confirmation; networking is off by default. See [effect checks](docs/SKILL-CHECKS.md) and [validation](docs/VALIDATION.md) for setup and the distinction between CLI protocol tests and target-model acceptance.

## 0.73.1 — 2026-11-12

Validate the external SkillSpector path against the real NVIDIA 2.13.4 CLI. Reject zero-file and inconsistent coverage claims, match the scanner inventory to the frozen directory, preserve file-level exclusion reasons, and detect content changes during inspection. Keep Go and NVIDIA reports separately visible after navigation and restore active scans after a browser refresh. Static fixture checks are separate from LLM, target Windows and business-workload acceptance.

See [Skill Center setup](docs/SKILL-CENTER.md) and [validation](docs/VALIDATION.md).

## 0.73.0 — 2026-11-12

Add an administrator Skill Center with native Go search across ClawHub, SkillsMP, skills.sh and GitHub, source snapshots, full-directory previews, bounded static checks and optional external NVIDIA SkillSpector jobs. Reports bind file paths, bytes and executable flags; installation verifies the snapshot and reuses workspace/environment targeting and complete-directory backups. Risky or incomplete inspections require explicit review and a recorded reason. Existing ZIP/directory imports and application Skill seeding/copying use the same built-in review gate.

Search sources fail independently. Missing or failed external scanners never count as completed checks. External SkillSpector protocol fixtures and a simulated CLI are verified separately from a real NVIDIA installation. Skill-Up and runtime enforcement remain future work. See the [Skill Center guide](docs/SKILL-CENTER.md) and [validation](docs/VALIDATION.md).

## 0.70.0 — 2026-11-08

Restore a usable everyday conversation context after setup. Kun maintenance preferences no longer select the daily Agent, implicit stale maintenance workspace choices recover to an ordinary workspace, and the ordinary startup route opens conversations with a valid Codex context. Valid workspace-specific Codex choices, explicit application bindings and existing session/deep-link identities remain.

Improve Codex effective-configuration reads with bounded connection admission, concurrent reads on an initialized connection, exclusive writes/lifecycle changes and coalescing only for identical reads still in flight. No completed configuration cache or local-TOML substitute is introduced. The read control disables duplicate clicks and shows local progress, failures and retry. First-time Docker environment preparation retains its separate command limits. OpenMontage 1.1.1, existing recipes, external Kun 0.17.0 and worker protocol 16 are unchanged. See [upgrading](docs/UPGRADING.md) and [validation](docs/VALIDATION.md).

## 0.69.1 — 2026-11-08

Further reduce the bundled OpenMontage source by excluding reviewed documentation-preview images and an unreferenced example logo. Record the exact omission list and retain the source bytes, paths and executable permission semantics of the remaining code, Skills, templates, fonts, audio and tests. No native template dependency is removed merely because it has a duplicate copy.

The shipped archive changes from gzip to XZ using a 32 MiB dictionary, reducing 17,846,107 bytes to 10,296,296 bytes while leaving 2,163 retained files unchanged. Extraction uses the existing Python standard library and needs no extra xz system package. The OpenMontage recipe becomes 1.1.1. Existing imported recipes, frozen contexts and images keep their original inputs; start a new build from the updated recipe to use the smaller bundle. Source preparation and package checks remain separate from actual Docker and business-task acceptance. See [build sources](docs/BUILD-SOURCES.md), [upgrading](docs/UPGRADING.md) and [validation](docs/VALIDATION.md).

## 0.69.0 — 2026-11-08

Package the pinned OpenMontage runtime source with its recipe instead of downloading the complete upstream repository archive during every cold build. Retain runtime code, required assets, upstream guides and licenses; omit only reviewed demonstration media with recorded provenance and archive identities. OpenMontage remains an independent recipe, and Python/npm dependencies still use their configured sources.

Archive downloads retained by existing frozen recipes can preserve validated partial transfers, resume when the server supports the required protocol, and report progress. Unverified or mismatched bytes never become usable cached archives. Shared base reuse, historical build identities and offline/smoke acceptance remain unchanged; no new build entry or public registry is introduced. See [build sources](docs/BUILD-SOURCES.md), [upgrading](docs/UPGRADING.md) and [validation](docs/VALIDATION.md).

## 0.68.0 — 2026-11-08

Build the six managed recipes on reusable tool bases: system packages and a Python virtual environment, then media tools and fonts, then Chromium where needed. Codex and domain-specific Python/npm dependencies stay in the recipe. Base Dockerfiles and their manifest are ordinary editable files, materialized with exported contexts; a direct standalone Docker build retains its installation path.

The existing build job prepares the required base stages before the recipe and records their progress in the same log. Reuse binds the parent image identity, platform, stage files and effective source arguments. Historical rebuilds retain frozen base identities and fail explicitly when a required frozen image is unavailable. Source capability detection includes declared base Dockerfiles, so APT settings remain available after extraction. No separate build entry or public registry is introduced.

Existing frozen/imported recipes keep their original inputs. The 0.67.1 temporary-space fix, offline/smoke checks, unprivileged recipe runtime and separate Codex runtime selection remain. External Kun stays at 0.17.0 with worker protocol 16. See [runtime reuse](docs/BUILD-RUNTIME.md), [upgrading](docs/UPGRADING.md) and [validation](docs/VALIDATION.md) for current checks and target-machine limits.

## 0.67.1 — 2026-11-08

Correct the temporary-space allowance used by the host's video-build image verification. A successfully built image could fail the offline HyperFrames precheck under the previous 768 MiB `/tmp` limit. The recipe, upstream binaries, doctor thresholds and offline/smoke acceptance conditions remain unchanged. Existing images can be rechecked after a normal host upgrade; readiness is recorded only after the checks pass.

The video-build offline probe and the general Build Center smoke container now use a 2 GiB tmpfs. The Python CLI's video-build doctor probe receives the same allowance. Other managed profile probes retain their previous sizes, and normal conversation containers retain their existing configuration.

The user reported that `rundesk-video-build:0.157.1` built successfully and passed 17/17 checks when only the check container's `/tmp` allowance was changed to 2 GiB. That is target-machine evidence, separate from this release's regression checks. See the [archived investigation](docs/VALIDATION.md#video-build-tmpfs-investigation-2026-11-08), [upgrade procedure](docs/UPGRADING.md) and [current validation scope](docs/VALIDATION.md).

## 0.67.0 — 2026-11-06

This release consolidates related guides and test suites, and shares common recipe inputs through explicit `sharedFiles` declarations. Recipes remain editable files. Preparing, packing or building a recipe materializes a complete context of ordinary files; local recipe files override declared shared targets, and a missing shared source fails explicitly. Frozen contexts and lock files remain self-contained.

The source tree is reduced from 896 to 801 files. Documentation is consolidated into 52 files, related validation scripts share fixtures, and five small Kun store query files become one. The English translation catalog is also reconciled with all 1,800 active runtime translations, and two secondary pages no longer load the translation runtime twice.

The shared Agent-Reach source retains the reviewed wheel-packaging patch and local installation. Generic templates remain self-contained. Existing user data, task behavior, API contracts, runtime bindings and frozen historical builds retain their existing semantics. External Kun remains 0.17.0 with worker protocol 16.

For deployment and compatibility, see [upgrading](docs/UPGRADING.md). Current behavior is described in [status](docs/STATUS.md), and actual checks and limitations in [validation](docs/VALIDATION.md). Earlier raw evidence remains in the preserved 0.65.0 source package; see [historical provenance](docs/validation/README.md).
