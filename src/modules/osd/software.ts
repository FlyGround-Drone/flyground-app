import { imageSettings, luminance, smooth, type ImageSettings } from "./video";
import type { Profile } from "./profiles";

function buffer(w: number, h: number, read = false) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  return canvas.getContext("2d", { willReadFrequently: read })!;
}

// Reuse the painter's projected triangles. No serialization or asynchronous SVG decoding per frame.
export function paintSvg(ctx: CanvasRenderingContext2D, svg: SVGSVGElement) {
  const { width: w, height: h } = ctx.canvas;
  const box = svg.viewBox.baseVal;
  ctx.fillStyle = svg.style.backgroundColor || "#dce6db";
  ctx.fillRect(0, 0, w, h);
  ctx.save();
  ctx.scale(w / box.width, h / box.height);
  ctx.translate(-box.x, -box.y);
  for (const node of svg.children) {
    if (!(node instanceof SVGPathElement)) continue;
    const path = new Path2D(node.getAttribute("d") ?? ""),
      style = node.style;
    if (style.fill && style.fill !== "none") {
      ctx.globalAlpha = Number(style.fillOpacity || 1);
      ctx.fillStyle = style.fill;
      ctx.fill(path);
    } else if (style.stroke) {
      ctx.globalAlpha = Number(style.strokeOpacity || 1);
      ctx.strokeStyle = style.stroke;
      ctx.lineWidth = Number.parseFloat(style.strokeWidth) || 1;
      ctx.stroke(path);
    }
  }
  ctx.restore();
}

export class VideoCanvas {
  readonly source = buffer(1, 1);
  private small = buffer(1, 1);
  private feed = buffer(1, 1);
  private meter = buffer(8, 5, true);
  private light = 0.5;
  private measured = -Infinity;
  private noise = buffer(256, 128);
  private readonly output;
  constructor(canvas: HTMLCanvasElement) {
    this.output = canvas.getContext("2d")!;
    const noise = this.noise.createImageData(256, 128);
    for (let i = 0; i < noise.data.length; i += 4) {
      noise.data[i] = noise.data[i + 1] = noise.data[i + 2] = Math.random() * 255;
      noise.data[i + 3] = 255;
    }
    this.noise.putImageData(noise, 0, 0);
  }
  resize(width: number, height: number) {
    const scale = Math.min(1, Math.sqrt(1000000 / Math.max(1, width * height)));
    const w = Math.max(1, Math.round(width * scale)),
      h = Math.max(1, Math.round(height * scale));
    for (const { canvas } of [this.source, this.feed, this.output]) {
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
    }
  }
  draw(p: Profile, signal: number, now: number, reduced: boolean, progress = 1) {
    const src = this.source.canvas,
      w = src.width,
      h = src.height;
    if (p.auto && p.type === "digital" && now - this.measured > 200) {
      this.meter.drawImage(src, 0, 0, 8, 5);
      const light = luminance(this.meter.getImageData(0, 0, 8, 5).data);
      this.light += (light - this.light) * (this.measured === -Infinity ? 1 : 0.25);
      this.measured = now;
    }
    const effect = imageSettings(p, signal, this.light);
    const scale =
      Math.min(1, effect.lines / h) * (effect.analog ? 0.68 : 1) * (0.92 + 0.08 * effect.sharpness);
    const sc = this.small,
      sw = Math.max(1, Math.round(w * scale)),
      sh = Math.max(1, Math.round(h * scale));
    if (sc.canvas.width !== sw || sc.canvas.height !== sh) {
      sc.canvas.width = sw;
      sc.canvas.height = sh;
    }
    sc.filter =
      "brightness(" +
      effect.brightness +
      ") contrast(" +
      effect.contrast +
      ") saturate(" +
      effect.saturation +
      ")";
    sc.drawImage(src, 0, 0, sw, sh);
    const ctx = this.feed;
    ctx.imageSmoothingEnabled = effect.sharpness < 0.7;
    ctx.drawImage(sc.canvas, 0, 0, w, h);
    this.breakup(effect, reduced ? 0 : now);
    if (progress === 1) this.output.drawImage(ctx.canvas, 0, 0);
    else this.transition(progress);
  }
  private breakup(effect: ImageSettings, now: number) {
    const ctx = this.feed,
      { width: w, height: h } = ctx.canvas;
    const { grain, tear, damage, analog } = effect;
    // Sample the immutable filtered image so each corrupted block avoids a canvas self-copy.
    const source = this.small.canvas,
      sy = source.height / h;
    const frame = Math.floor(now / 55);
    const hash = (i: number) => {
      const a = Math.sin(i * 53.41 + frame * 11.36) * 43758.5;
      return a - Math.floor(a);
    };
    ctx.save();
    if (analog) {
      for (let i = 0; i < Math.floor(40 * tear); i++) {
        const y = hash(i) * h,
          offset = (hash(i + 55) - 0.5) * w * tear * 0.2,
          lines = 1 + hash(i + 315) * h * 0.025;
        ctx.drawImage(source, 0, y * sy, source.width, lines * sy, offset, y, w, lines);
      }
      ctx.fillStyle = "#00000024";
      for (let y = 0; y < h; y += 3) ctx.fillRect(0, y, w, 1);
      ctx.globalAlpha = grain;
      ctx.translate(-hash(1) * 256, -hash(2) * 128);
      ctx.fillStyle = ctx.createPattern(this.noise.canvas, "repeat")!;
      ctx.fillRect(0, 0, w + 256, h + 128);
    } else {
      const size = Math.max(3, Math.round((h / 34) * damage + 2));
      ctx.imageSmoothingEnabled = false;
      for (let i = 0; i < Math.floor(1700 * damage * damage); i++) {
        const x = Math.floor((hash(i) * w) / size) * size,
          y = Math.floor((hash(i + 999) * h) / size) * size;
        ctx.drawImage(
          source,
          Math.floor((x * source.width) / w),
          Math.floor(y * sy),
          1,
          1,
          x,
          y,
          size * 2,
          size,
        );
      }
    }
    ctx.restore();
  }
  private transition(p: number) {
    const c = this.output,
      { width: w, height: h } = c.canvas;
    const s = Math.min(w / 440, h / 260) * (0.8 + 0.35 * p + 5 * smooth(0.48, 1, p));
    c.save();
    const nod = Math.sin(p * Math.PI);
    c.drawImage(
      this.source.canvas,
      -0.07 * w * nod,
      -0.015 * h * nod,
      w * (1 + 0.1 * nod),
      h * (1 + 0.1 * nod),
    );
    c.fillStyle = "rgba(6,11,15," + smooth(0, 0.84, p) * 0.82 + ")";
    c.fillRect(0, 0, w, h);
    c.translate(w * (0.5 - 0.045 * Math.sin(p * 6)), h * (1.55 - 1.05 * smooth(0, 0.48, p)));
    c.rotate(-0.15 * (1 - p) + 0.04 * Math.sin(6 * p));
    c.scale(s, s);
    const frame = c.createLinearGradient(0, -95, 0, 95);
    frame.addColorStop(0, "#596166");
    frame.addColorStop(0.2, "#22262b");
    frame.addColorStop(1, "#07090e");
    for (const x of [-92, 92]) {
      c.fillStyle = "#15181e";
      c.beginPath();
      c.roundRect(x - 23, -105, 46, 22, 6);
      c.fill();
      c.fillStyle = "#525d64";
      c.fillRect(x - 13, -110, 26, 6);
    }
    c.beginPath();
    c.moveTo(-145, -91);
    c.bezierCurveTo(-230, -91, -230, 90, -147, 90);
    c.bezierCurveTo(-4, 110, -40, 24, 0, 24);
    c.bezierCurveTo(40, 24, 4, 110, 147, 90);
    c.bezierCurveTo(230, 90, 230, -91, 145, -91);
    c.bezierCurveTo(68, -103, -68, -103, -145, -91);
    c.fillStyle = frame;
    c.fill();
    c.lineWidth = 10;
    c.strokeStyle = "#15181e";
    c.stroke();
    c.lineWidth = 2;
    c.strokeStyle = "#59636c";
    c.stroke();
    for (const x of [-92, 92]) {
      c.save();
      c.translate(x, 0);
      c.beginPath();
      c.arc(0, 0, 71, 0, Math.PI * 2);
      c.fillStyle = "#080a10";
      c.fill();
      c.lineWidth = 4;
      c.strokeStyle = "#373e44";
      c.stroke();
      c.beginPath();
      c.arc(0, 0, 59, 0, Math.PI * 2);
      c.clip();
      c.rotate(Math.PI);
      c.drawImage(this.feed.canvas, -72, -59, 144, 118);
      const lens = c.createRadialGradient(-15, -8, 12, 0, 0, 60);
      lens.addColorStop(0, "#644add18");
      lens.addColorStop(0.78, "#1b243154");
      lens.addColorStop(1, "#020515eb");
      c.fillStyle = lens;
      c.fillRect(-60, -60, 120, 120);
      c.restore();
    }
    c.restore();
    c.globalAlpha = smooth(0.79, 1, p);
    c.drawImage(this.feed.canvas, 0, 0);
    c.globalAlpha = 1;
  }
}
