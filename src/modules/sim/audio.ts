import { airVelocity, type FlightConditions } from "./conditions";
import type { FlightMap } from "@/modules/maps/load";
import { soundscape } from "@/platform/sound";
import { length } from "@flyground/editor/modules/sim/math";
import type { Snapshot } from "./contracts";

// Created only on a user gesture. No downloads, microphone or audio work in the physics worker.
export class FlightAudio {
  constructor(private ambience?: ArrayBuffer, private map?: FlightMap) {}
  private soundscape?:ReturnType<typeof soundscape>;
  private ctx?: AudioContext;
  private master?: GainNode;
  private air?: GainNode;
  private motors: { source: OscillatorNode; gain: GainNode }[] = [];
  private build() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const master = ctx.createGain();
    master.gain.value = 0;
    master.connect(ctx.destination);
    this.master = master;
    this.soundscape = soundscape(ctx, master, this.map);
    if (this.ambience) void ctx.decodeAudioData(this.ambience.slice(0)).then(buffer => {
      if (ctx !== this.ctx) return;
      const loop = ctx.createBufferSource(), gain = ctx.createGain();
      loop.buffer = buffer;
      loop.loop = true;
      gain.gain.value = 0.18;
      loop.connect(gain).connect(master);
      loop.start();
    }).catch(() => {});
    const filter = ctx.createBiquadFilter();
    filter.type = "lowpass";
    filter.frequency.value = 1800;
    filter.connect(master);
    for (let i = 0; i < 4; i++) {
      const source = ctx.createOscillator(),
        gain = ctx.createGain();
      source.type = "triangle";
      gain.gain.value = 0;
      source.connect(gain).connect(filter);
      source.start();
      this.motors.push({ source, gain });
    }
    const noise = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
    const samples = noise.getChannelData(0);
    for (let i = 0; i < samples.length; i++) samples[i] = Math.random() * 2 - 1;
    const wind = ctx.createBufferSource(),
      air = ctx.createGain();
    wind.buffer = noise;
    wind.loop = true;
    air.gain.value = 0;
    wind.connect(air).connect(filter);
    wind.start();
    this.air = air;
  }
  play(volume: number) {
    try {
      if (!this.ctx) this.build();
      void this.ctx?.resume().catch(() => {});
      this.master?.gain.setTargetAtTime(volume, this.ctx?.currentTime ?? 0, 0.03);
    } catch {
      this.dispose();
    }
  }
  update(snapshot: Snapshot, conditions: FlightConditions, blades = 3) {
    if (!this.ctx || !this.air) return;
    const now = this.ctx.currentTime;
    const signal = snapshot.signal ?? 1;
    const reception = snapshot.immersion ? 0.08 : signal < 0.5 && Math.sin(snapshot.time * 47) > signal ? 0.05 : signal;
    this.soundscape?.(snapshot,reception);
    this.motors.forEach(({ source, gain }, i) => {
      const power = snapshot.motors[i];
      source.frequency.setTargetAtTime(
        snapshot.rpm ? (snapshot.rpm[i] * blades) / 60 : (97 + power * 540) * (1 + i * 0.014),
        now,
        0.022,
      );
      gain.gain.setTargetAtTime(snapshot.armed && power > 0 ? (0.023 + 0.065 * power) * reception : 0, now, 0.018);
    });
    this.air.gain.setTargetAtTime(
      Math.min(0.27, length(airVelocity(snapshot.velocity, conditions, snapshot.time)) * 0.014 * reception + (1 - reception) * (snapshot.immersion ? 0.025 : 0.14)),
      now,
      0.05,
    );
  }
  silence() {
    if (!this.master || !this.ctx) return;
    const now = this.ctx.currentTime;
    for (const node of [this.master, this.air, ...this.motors.map((m) => m.gain)]) {
      node?.gain.cancelScheduledValues(now);
      node?.gain.setValueAtTime(0, now);
    }
    void this.ctx.suspend().catch(() => {});
  }
  dispose() {
    void this.ctx?.close().catch(() => {});
    this.soundscape=undefined;
    this.ctx = undefined;
    this.master = undefined;
    this.air = undefined;
    this.motors = [];
  }
}
