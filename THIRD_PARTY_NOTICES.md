# Third-party notices

RunDesk project code is MIT licensed. Dependencies are pinned in go.mod/go.sum and retain their upstream licenses. The Kun engine and SDK are included under [kun/](kun/) with their original [engine license](kun/LICENSE), [SDK license](kun/sdk/LICENSE) and [dependency notices](kun/THIRD_PARTY_NOTICES.md). Full portable packages retain these notices in LICENSES/kun and LICENSES/kun-sdk-LICENSE.txt. The source archive excludes the Go toolchain, Node.js, npm, Codex and test browsers.

## Incorporated PiG source

RunDesk retains the MCP SSE decoder in internal/mcp/sse.go from [MichaelKinsy/PiG](https://github.com/MichaelKinsy/PiG), commit `827932db70e545b34c3f1d9c04f58a70eacd3b28`, under MIT. The provider SSE decoder and selected regression test are included in [the Kun engine](kun/docs/UPSTREAM.md).

Copyright Hewlett Packard Enterprise Development LP. Copyright (c) 2025 Mario Zechner (upstream Pi, as attributed by PiG). Original texts are preserved in LICENSES/PiG-MIT.txt and LICENSES/Pi-MIT.txt. Exact file mappings, original hashes and local changes are recorded in [UPSTREAM](docs/UPSTREAM.md).

PiG browser assets, Node extensions and full runtime are not included. Thanks to the PiG and Pi contributors; no upstream endorsement is implied.

## HarnessRouter design reference

HarnessRouter/UHP informed the application-to-backend abstraction and capability documentation. No source, schemas or assets from that project are distributed here. See [UPSTREAM](docs/UPSTREAM.md) for the scope of the reference and acknowledgements.

## Runtime profile dependencies

The news and people-search recipes install Agent-Reach from a pinned MIT fork. The original video-build recipe prepares HyperFrames/GSAP and can optionally include the pinned video-use source. These tools are separate from RunDesk's host code; built images must retain their component notices. Exa/Jina are external hosted services. The [shared dependency notices](recipes/news2douyin/THIRD_PARTY.md) describe these original profiles.

The independent [HyperFrames](recipes/hyperframes/README.md), [video-use](recipes/video-use/README.md), and [OpenMontage](recipes/openmontage/README.md) profiles have their own pinned sources and licensing records. The OpenMontage recipe includes its [AGPL license text](recipes/openmontage/upstream/LICENSE-AGPL-3.0.txt) and a pinned runtime source archive. Its [bundle provenance](recipes/openmontage/upstream/source-bundle.json) records the original archive and the explicitly omitted demonstration/preview media; all retained source files keep their original bytes. It remains separate from the original video-build profile. See [upstream environments](docs/UPSTREAM-VIDEO-ENVIRONMENTS.md) for provenance and redistribution boundaries.

Wigolo was evaluated in earlier versions and is no longer included in the current recipes. Its removed integration guide is not a current setup dependency.
