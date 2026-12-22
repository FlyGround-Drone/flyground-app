import { useEffect, useRef, useMemo } from "react";
import { grid } from "@/modules/studio/ground";
import { degrees, pointAt, parts, type Stroke } from "@/modules/studio/project";
import { markers } from "./route";
import { useWords } from "./words";
import type { StageProps } from "./stage";

// Keep layout, terrain, selection and numeric editing usable without WebGL2.
export function Plan(props: StageProps) {
  const w = useWords(),
    canvas = useRef<HTMLCanvasElement>(null),
    p = props.d.manifest.studio;
  const terrain = useMemo(() => grid(p), [p]);
  useEffect(() => {
    const el = canvas.current!,
      ctx = el.getContext("2d")!,
      rows = parts(p);
    const { at, zoom } = props.focus;
    const scale = () => Math.min(el.width, el.height) / zoom;
    function draw() {
      el.width = el.clientWidth;
      el.height = el.clientHeight;
      const s = scale();
      ctx.translate(el.width / 2 - s * at.x, el.height / 2 + s * at.y);
      ctx.scale(s, -s);
      const step = terrain.step;
      for (let j = 0; j < terrain.n && p.relief !== "none"; j++)
        for (let i = 0; i < terrain.n; i++) {
          const n = i + j * terrain.side;
          ctx.fillStyle =
            p.strokes[terrain.paints[n] - 1]?.material.color ??
            "hsl(92 26% " + (60 + terrain.levels[n] * 0.6) + "%)";
          ctx.fillRect(i * step - p.span / 2, j * step - p.span / 2, step + 1 / s, step + 1 / s);
        }
      for (const o of rows) {
        ctx.save();
        ctx.translate(o.position.x, o.position.y);
        ctx.rotate(o.yaw * degrees);
        ctx.fillStyle = props.ids.includes(o.id) ? "#eb8547" : o.color;
        ctx.fillRect(-o.dimensions.x / 2, -o.dimensions.y / 2, o.dimensions.x, o.dimensions.y);
        ctx.restore();
      }
      markers(p).forEach((m, i) => {
        ctx.save();
        ctx.translate(m.position.x, m.position.y);
        ctx.scale(1 / s, -1 / s);
        ctx.fillStyle = "#20432d";
        ctx.beginPath();
        ctx.arc(0, 0, 12, 0, 2 * Math.PI);
        ctx.fill();
        ctx.fillStyle = "white";
        ctx.textAlign = "center";
        ctx.font = "12px sans-serif";
        ctx.fillText(String(i + 1), 0, 4);
        ctx.restore();
      });
    }
    const obs = new ResizeObserver(draw);
    obs.observe(el);
    draw();
    let stroke: Stroke | undefined;
    function place(e: PointerEvent) {
      const b = el.getBoundingClientRect(),
        s = scale();
      const x = (e.clientX - b.left - el.width / 2) / s + at.x,
        y = at.y - (e.clientY - b.top - el.height / 2) / s;
      const v = pointAt(x, y, terrain.at(x, y));
      if (props.brush) {
        stroke ??= { ...props.brush, level: v.z, points: [] };
        if (stroke.points.length < 256) stroke.points.push([x, y]);
      } else {
        const hit = p.objects.findLast((o) => {
          const dx = x - o.position.x,
            dy = y - o.position.y,
            a = o.yaw * degrees;
          return (
            Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) <= o.dimensions.x / 2 &&
            Math.abs(dy * Math.cos(a) - dx * Math.sin(a)) <= o.dimensions.y / 2
          );
        });
        props.hit(v, hit?.id, e.shiftKey);
      }
    }
    const down = (e: PointerEvent) => {
      el.setPointerCapture(e.pointerId);
      place(e);
    };
    const move = (e: PointerEvent) => {
      if (stroke) place(e);
    };
    function up(e: PointerEvent) {
      if (stroke && e.type !== "pointercancel") props.painting(stroke);
      stroke = undefined;
    }
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    el.addEventListener("pointerup", up);
    el.addEventListener("pointercancel", up);
    return () => {
      obs.disconnect();
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("pointercancel", up);
    };
  }, [p, props, terrain]);
  return (
    <>
      <canvas className="st-plan" ref={canvas} />
      <small className="st-plan-hint">{w("plan")}</small>
    </>
  );
}
