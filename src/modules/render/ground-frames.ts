const stallMs = 4000;

// A browser can issue callbacks faster than an integrated GPU can draw. Do
// not let a resolution change block the main thread behind seconds of work.
// Poll an older fence without waiting. Input and the flight worker keep going.
export class GroundFrames {
  private pending: WebGLSync[] = [];
  private elapsedMs = 0;
  private firstMiss?: number;
  get stalled() {
    return this.firstMiss !== undefined && this.elapsedMs - this.firstMiss >= stallMs;
  }
  begin(gl: WebGL2RenderingContext, deltaMs: number) {
    this.elapsedMs += deltaMs;
    if (this.pending.length === 2) {
      const first = this.pending[0];
      if (gl.clientWaitSync(first, 0, 0) === gl.TIMEOUT_EXPIRED) {
        // The first interval can include time spent paused in on-demand mode.
        this.firstMiss ??= this.elapsedMs;
        return 0;
      }
      gl.deleteSync(first);
      this.pending.shift();
    }
    const interval = this.elapsedMs;
    this.elapsedMs = 0;
    this.firstMiss = undefined;
    return interval;
  }
  submitted(gl: WebGL2RenderingContext) {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (fence) this.pending.push(fence);
  }
  // Finish the first upload before accepting pilot input. A synchronous
  // finish() here would also block the cancel button on slow devices.
  async warmup(gl: WebGL2RenderingContext, signal: AbortSignal) {
    const fence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
    if (!fence) return false;
    try {
      gl.flush();
      const deadline = performance.now() + stallMs;
      while (!signal.aborted) {
        const status = gl.clientWaitSync(fence, 0, 0);
        if (status !== gl.TIMEOUT_EXPIRED) return status !== gl.WAIT_FAILED;
        if (performance.now() >= deadline) break;
        await new Promise<void>((resolve) => setTimeout(resolve, 16));
      }
      return false;
    } finally {
      gl.deleteSync(fence);
    }
  }
  dispose(gl: WebGL2RenderingContext) {
    for (const entry of this.pending) gl.deleteSync(entry);
    this.pending.length = 0;
    this.elapsedMs = 0;
    this.firstMiss = undefined;
  }
}
