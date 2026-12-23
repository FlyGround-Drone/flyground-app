---
name: flyground-app
description: Maintain FlyGround Simulator and verify changes to portable projects, browser interactions and shared source.
---

# Simulator

1. Read the README. Check exports.json before editing. Install the packages with `npm run upstream` and trace each dependency to the revision in upstream.lock.json. Never patch generated files.
2. Trace the relevant view into src/modules and the worker entry points. Keep host-specific behavior outside the exported modules.
3. Preserve validation at file boundaries, byte limits, cancellation and object URL disposal. Use synthetic fixtures that can be shared.
4. Check keyboard, touch and gamepad handling, the native and WebAssembly controllers, offline storage, replays and both rendering paths.
5. Verify the supported desktop and touch paths. Run the documented checks and record any hardware-dependent tests that were skipped.
