# FlyGround Simulator

Use Node 22 and npm 11.6 with the committed lockfile. Start with README.md and CONTRIBUTING.md.
Read `.agents/skills/flyground-app/SKILL.md` for project checks. Use the local React, frontend design and devenv skills when relevant.
Read the installed Next.js documentation before changing routing or builds.

Keep files local. Avoid telemetry, identity providers, remote databases and hosted assets.
Preserve existing behavior, CSS, keyboard and touch access, and English, French and Spanish messages.
Check keyboard, touch and gamepad handling, the native and WebAssembly controllers, offline storage, replays and both rendering paths.
Run `npm run upstream` after installation or pin changes. Treat packages/, dependencies/ and upstream.lock.json as generated. Change shared files in the owning project first.
Validate with `npm run check`, `npm run build` and `npm run test:browser`.
