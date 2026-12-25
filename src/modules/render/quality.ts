export type Quality = "auto" | "low" | "medium" | "high";
export class FrameBudget {
  level = 0;
  private values: number[] = [];
  private lastReview = 0;
  private lastChange = 0;
  p95 = 0;
  fps = 0;
  resetWindow(now: number) {
    this.values = [];
    this.lastReview = 0;
    this.lastChange = now;
    this.p95 = 0;
    this.fps = 0;
  }
  record(deltaMs: number, now: number, mode: Quality, ceiling = 2) {
    if (mode === "auto") this.level = Math.min(this.level, ceiling);
    // A single blocked frame can stop input long before it affects the p95.
    // Keep measuring slow frames, but defer the next promotion after a stall.
    if (mode === "auto" && deltaMs > 160 && Number.isFinite(deltaMs)) {
      this.level = 0;
      this.lastChange = now;
    }
    // Slow frames must remain in the budget: discarding stalls would conceal
    // overload and prevent the automatic renderer fallback on very slow devices.
    if (Number.isFinite(deltaMs) && deltaMs > 0) this.values.push(deltaMs);
    if (this.values.length > 300) this.values.shift();
    if (now - this.lastReview < 1000 || this.values.length < 10) return this.level;
    this.lastReview = now;
    const sorted = [...this.values].sort((a, b) => a - b);
    this.p95 = sorted[Math.floor((sorted.length - 1) * 0.95)];
    this.fps = 1000 / (this.values.reduce((a, b) => a + b, 0) / this.values.length);
    if (mode !== "auto") this.level = { low: 0, medium: 1, high: 2 }[mode];
    else if (this.p95 > 26 && this.level > 0 && now - this.lastChange > 2000) {
      this.level--;
      this.lastChange = now;
      this.values = [];
    } else if (
      this.p95 < 20 &&
      this.level < ceiling &&
      now - this.lastChange > 12000 &&
      this.values.length >= 240
    ) {
      this.level++;
      this.lastChange = now;
      this.values = [];
    }
    return this.level;
  }
}
