import { PerspectiveCamera, Scene } from "three";
import { SVGRenderer } from "three/addons/renderers/SVGRenderer.js";
import { makeScene, updateView, type FlightFrames } from "@/modules/render/scene";
import { catalog } from "@/modules/catalog/state";
import { ARENA } from "@/modules/sim/reference";

// Exercise the simulator's software renderer independently of the worker clock.
const scene = new Scene(),
  camera = new PerspectiveCamera(90, 16 / 9, 0.035, 400);
const world = makeScene(ARENA, catalog.drones[0].build.profile, true, false, 10);
scene.add(world.root);
const renderer = new SVGRenderer();
renderer.setSize(960, 540);
renderer.setQuality("low");
renderer.setPrecision(2);
document.body.appendChild(renderer.domElement);
const frames: FlightFrames = { current: null, previous: null, receivedAt: 0 };
const worker = new Worker("physics.worker.js", { type: "module" });
const intervals: number[] = [],
  heapMiB: number[] = [];
let previous = 0,
  raf = 0,
  minAltitude = Infinity;
function draw(now: number) {
  if (previous) intervals.push(now - previous);
  previous = now;
  updateView(camera, world.drone, frames, "fpv", 10);
  renderer.render(scene, camera);
  raf = requestAnimationFrame(draw);
}

const output = document.querySelector("pre")!;
worker.onerror = (event) => {
  output.textContent = event.message;
};
worker.onmessage = ({ data }) => {
  if (data.snapshot) {
    minAltitude = Math.min(minAltitude, data.snapshot.position.z);
    frames.previous = frames.current;
    frames.current = data.snapshot;
    frames.receivedAt = performance.now();
    if (!raf) raf = requestAnimationFrame(draw);
    // Chromium's optional JS heap counter is not total device or Wasm memory.
    const memory = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
    if (memory && data.steps >= heapMiB.length * 10000) heapMiB.push(memory.usedJSHeapSize / 2 ** 20);
    return;
  }
  cancelAnimationFrame(raf);
  worker.terminate();
  if (!intervals.length) {
    output.textContent = JSON.stringify({ browser: navigator.userAgent, ...data });
    return;
  }
  const fps = (intervals.length * 1000) / intervals.reduce((a, b) => a + b, 0);
  intervals.sort((a, b) => a - b);
  output.textContent = JSON.stringify(
    {
      browser: navigator.userAgent,
      ...data,
      minAltitude,
      fps,
      frameP95Ms: intervals[Math.ceil(intervals.length * 0.95) - 1],
      maxFrameMs: intervals.at(-1),
      heapMiB,
    },
    null,
    2,
  );
};
worker.postMessage(location.search === "?short");
