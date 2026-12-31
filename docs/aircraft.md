# Practice quad

The local catalog contains a synthetic 5-inch quad with a 4S battery. The manual and trainer entries use the same frame and components. The trainer opens in Angle mode with position assistance. These are simulator estimates, unsuitable for configuring physical aircraft.

The local component definitions live in `src/modules/catalog/engine.ts`. Keep IDs stable for saved builds and replays. The frame dimensions are in millimetres. Mass is in grams before the shared aircraft calculation converts to SI. Match battery and motor cells, prop diameter, clearance, pitch and motor KV.

Use `npm test` to verify both starter builds against the flight schema and `npm run test:firmware` for native and browser controller parity. Use the workshop to copy and edit a configuration. An optional local GLB changes appearance only. Back up your model separately from the settings JSON.

## Component flight model

The 1 ms step uses the existing PX4 controller and Rapier body. Each rotor sees the air-relative velocity of the centre of mass plus the local velocity from body rotation. In the forward-right-down body frame, XY is the disk plane and positive Z is descent through the wake.

- **Idle.** The practice motor targets 600 rpm in flight. Its 0.5 A electronics load leaves little room for motor current at idle. A sweep of yaw D from 0.003 down to zero in steps of 0.001 found that only zero held the target within 10% at full, half and 20% charge with both practice props. The test also checks motor ripple, yaw drift, step response and release. This setting applies to the practice preset only.
- **Wake.** [Quadcopter descent experiments and simulations](https://www.sciencedirect.com/science/article/pii/S1877750325000055) motivate centring recirculation near one induced velocity. For descent ratio r, the estimated weight is `max(0, r × (2 − r))²`. It has smooth edges at zero and twice the induced speed. Crossflow reduces ingestion and clears the existing eight-radius wake faster. Recirculation reduces the positive inflow gain on thrust and torque. The existing deterministic fluctuations remain local to each rotor.
- **Disk drag.** Following the direction of the [H-force described by Gill and D’Andrea](https://www.mdpi.com/2504-446X/3/4/77), each hub resists its in-plane airspeed in proportion to shaft speed. At 8 m/s and static hover rpm the four hubs together replace 10% of the mean horizontal frame drag coefficient. Subtracting the same coefficient from both frame axes preserves drag on either axis at that reference point. Camera and vertical drag stay separate. Applying the combined force once per hub lets the body respond to the resulting moments.

The wake envelope, 10% split and 8 m/s reference are calibration assumptions. Static propeller sweeps and repeatable maneuvers cannot establish real flight accuracy. Synchronized flight logs would allow direct validation.

## Reproduce the comparison

After preparing the browser firmware, run `node --import tsx scripts/flight-metrics.ts`. Use the same test files with each revision. Each maneuver starts with a fresh aircraft in still air and 400 ms at the static hover command.

| Maneuver | Measurement |
| --- | --- |
| Angle braking | From 10 to 1 m/s with −30% pitch. Horizontal distance in m, time in ms and peak deceleration in m/s². |
| Dive | From 10 m/s down at 1.35 times hover command, capped at full throttle. Time to arrest descent, height lost and residual horizontal speed. |
| Roll | Full Acro roll for one nominal revolution, then Angle. Maximum height lost through recovery and time to return within 5° of level and 10°/s of zero roll rate. |
| Restart | Cut throttle for 500 ms and restore hover. Time to 90% of the final 100 ms mean thrust and peak vertical acceleration over 500 ms. |
| Wake exit | Descend at the ideal hover induced speed for 300 ms, then apply an 8 m/s wind and the dive recovery command. Report peak and RMS combined roll/pitch rates in °/s over the first second. Over three seconds, record the end of the last 100 ms window with a swing above 1°/s on either axis. |

Build the isolated browser benchmark from the repository root. It uses the practice arena and the software renderer. No benchmark code runs in the application.

```sh
mkdir -p build/bench
cp -r public/firmware tests/benchmark/index.html build/bench/
node_modules/.bin/esbuild tests/benchmark/flight.ts tests/benchmark/physics.worker.ts \
  --format=esm --bundle --minify '--external:/firmware/*' --target=chrome111 --outdir=build/bench
python3 -m http.server 3210 --bind 127.0.0.1 --directory build/bench
```

Open [the benchmark](http://127.0.0.1:3210/) in a foreground Chrome tab. For Chrome on a connected Android phone, use `adb reverse tcp:3210 tcp:3210` and the same address. Record device and browser, alternate revisions under the same load and compare the median time per 1,000 steps against a +10% budget. Each run discards five warmups and measures five batches. With five samples the nearest-rank p95 is the slowest batch. Use [the short run](http://127.0.0.1:3210/?short) for repetitions.

The full run also clocks 120,000 steps of position hold, turns, descents and recoveries in a worker. Each ten-second cycle cuts throttle for 500 ms and recovers at 80% for 350 ms. The run stops if the aircraft disarms or descends into the arena obstacles below 3 m. Compare the first and last 30 seconds, per-second p95, longest batch, worker lag, frame intervals and optional JS heap samples. Heap samples cover the page and cannot rule out worker or native memory growth. Touch emulation alone provides no hardware performance evidence.
