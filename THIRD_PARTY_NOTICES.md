# Third-party notices

FlyGround code is source-available under [LICENSE](LICENSE). Third-party licenses, earlier GPL grants and previous CC0 dedications remain in effect. The [runtime notices](public/open-source-notices.txt) and [dependency inventory](docs/dependencies.json) are generated with `npm run licenses` from the installed dependencies. Platform-specific binaries may differ.

| Component | License / provenance |
| --- | --- |
| PX4 1.17.0 control libraries | BSD-3-Clause. unmodified RateControl, AttitudeControl, matrix and math utilities. Exact reviewed file hashes, upstream commit and archive hash are in `vendor/px4-source.json`. The full autopilot, hardware drivers, OS and simulation plugins are not included. All included copyright/license blocks are preserved in source and public notices. |
| Next.js, React, Three, R3F, Drei, Tailwind, Radix, shadcn/ui, Zod, idb-keyval | MIT. exact installed versions and hashes in `docs/dependencies.json` / npm lockfile |
| [Splat.js](https://github.com/arrival-space/splat.js/tree/a84620c05f210a304b2d8de1d5c9f19d3657126f) | MIT, © 2026 Stratum1 GmbH. Browser camera recovery and Gaussian fitting. |
| [Depth Anything 3](https://github.com/ByteDance-Seed/Depth-Anything-3/tree/3d835ec1a5802d64a8b8b15f817a1ab54809bfe4) | Apache-2.0 for the Small and Base checkpoints and source used here. DA3 © 2025 ByteDance Ltd. and/or its affiliates. DINOv2 © Meta Platforms, Inc. and affiliates. [Export modifications and provenance](https://github.com/FlyGround-Drone/flyground-video-to-map/blob/main/src/modules/studio/reconstruction/models.json). |
| [ONNX Runtime Web 1.31.1](https://github.com/microsoft/onnxruntime/tree/v1.31.1) | MIT, Microsoft Corporation. [Upstream notices](docs/licenses/onnxruntime-notices.txt). |
| Rapier JavaScript/Wasm | Apache-2.0, official `@dimforge/rapier3d-compat` 0.21.0 package |
| class-variance-authority | Apache-2.0 (verified package metadata, not assumed MIT) |
| Lucide | ISC |
| Emscripten SDK / generated runtime | Official pinned 6.0.12. MIT/NCSA. Runtime notices and musl's MIT/BSD component notices are copied from the pinned SDK into `docs/licenses` and public notices. development tool, not a SaaS subscription |
| Vitest / Playwright | MIT / Apache-2.0. development/test dependencies |
| Basis Universal transcoder | [Binomial LLC](https://github.com/BinomialLLC/basis_universal), Apache-2.0. Distributed unmodified from the pinned Three.js package. |

Development skills retain their upstream terms. See the commit and file hashes in [skills-lock.json](docs/skills-lock.json). The Vercel React skill declares MIT. The Anthropic frontend design and Cachix devenv skills include Apache 2.0 licenses.
Manrope is distributed under the [SIL Open Font License](docs/licenses/manrope-OFL.txt). The adapted shadcn components retain the [MIT notice](docs/licenses/shadcn-MIT.txt). Spark and its WebAssembly dependencies have separate notices in docs/licenses.
Optional Sharp distributions include LGPL components such as libvips. Preserve applicable source and redistribution rights when distributing binaries. caniuse-lite includes CC BY 4.0 data.
