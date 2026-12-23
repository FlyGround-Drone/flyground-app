# FlyGround Simulator

Fly the practice quad with a keyboard, touch controls or a USB radio. Build your own map and aircraft, try six lessons, and save local replays.

## Run locally

Install Docker with Compose. Clone the repository and run the following in a terminal.

```sh
git clone https://github.com/FlyGround-Drone/flyground-app.git
cd flyground-app
docker compose up --build
```

Open [127.0.0.1:3200](http://127.0.0.1:3200) in a current Chrome browser. No account, API key or database is required. Stop with `docker compose down`.

Choose **Fly now** or **First lesson**. Open **Maps → Create a map** to build a course or reconstruct a clip. In the 3D editor, import an exported JSON project, GLB or SPLAT. Use **Test flight** to try it immediately, or **Save locally** to fly later from Maps. Video reconstruction needs WebGPU and downloads model weights on first use.

The practice arena and [configurable training quad](docs/aircraft.md) work without a catalog. The simulator pins both creative tools and exports reusable flight code in `exports.json`. Browser storage is tied to this address and browser profile. Export backups before clearing it.

![Local flight](docs/desktop.png)

[Touch layout](docs/touch.png)

## Develop

Use Node 22 and npm 11.6.0. For the pinned PX4 controller you also need Python 3.12, Git, C++ and standard build tools. The first run downloads Emscripten into `.cache`. A `devenv.nix` shell is included.

```sh
npx --yes npm@11.6.0 ci
npm run upstream
npm run prepare:browser
npm run build:firmware -- --target native
npm run dev
```

Stop the development server before running the production browser tests.

```sh
npm run check
npm run licenses
npm run build
npx playwright install chrome
npm run test:browser
```

[Open an issue](https://github.com/FlyGround-Drone/flyground-app/issues) or read [Contributing](CONTRIBUTING.md) to submit changes.

The editor and video tools are pinned in `upstream.lock.json`. `npm run upstream` installs their verified sources under the ignored `packages/` directory. Flight components and local defaults live in `src/`. Other hosts can supply their own `src/platform/` adapters.

[Simulator](https://github.com/FlyGround-Drone/flyground-app) · [3D editor](https://github.com/FlyGround-Drone/flyground-map-editor) · [Video to map](https://github.com/FlyGround-Drone/flyground-video-to-map)

## License

[Source-available for noncommercial use](LICENSE). Commercial use and public hosting require prior written permission. Third-party components retain their [own terms](THIRD_PARTY_NOTICES.md). Use only media you have the right to process and share.
