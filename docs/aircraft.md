# Practice quad

The local catalog contains a synthetic 5-inch quad with a 4S battery. The manual and trainer entries use the same frame and components. The trainer opens in Angle mode with position assistance. These are simulator estimates, unsuitable for configuring physical aircraft.

The local component definitions live in `src/modules/catalog/engine.ts`. Keep IDs stable for saved builds and replays. The frame dimensions are in millimetres. Mass is in grams before the shared aircraft calculation converts to SI. Match battery and motor cells, prop diameter, clearance, pitch and motor KV.

Use `npm test` to verify both starter builds against the flight schema and `npm run test:firmware` for native and browser controller parity. Use the workshop to copy and edit a configuration. An optional local GLB changes appearance only. Back up your model separately from the settings JSON.
