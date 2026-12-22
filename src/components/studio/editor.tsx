import { useEffect, useRef, useState, useMemo, useCallback } from "react";
import { startTest } from "@/platform/flight";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  CloudUpload,
  Copy,
  Crosshair,
  Flag,
  FolderOpen,
  Grid3X3,
  Layers3,
  Mountain,
  MousePointer2,
  Move3d,
  Paintbrush,
  Play,
  Redo2,
  Rotate3d,
  Scaling,
  Settings2,
  Trash2,
  Undo2,
  Upload,
  X,
} from "lucide-react";
import { validateMap } from "@/modules/maps/schema";
import { IDENTITY_TRANSFORM } from "@/modules/maps/geometry";
import { backup, remember, restoreSnapshot, type Draft } from "@/modules/studio/drafts";
import { brushes, pointAt, key, type Piece, type MapProjectV3, type Stroke } from "@/modules/studio/project";
import { buildKit, type Kit, kits } from "@/modules/studio/kits";
import { distribute, grid, scenery } from "@/modules/studio/ground";
import { opening } from "@/modules/studio/models";
import type { Vec3 } from "@/modules/maps/contracts";
import type { TestSession } from "./flight";
import { useWords, type Word } from "./words";
import { Vector3 } from "three";
import { changed, orientSelection, resizeFrame } from "@/modules/studio/transforms";
import Stage, { type StageProps } from "./stage";
import { Field, Materials, XYZ } from "./fields";
import { Route, markers, moveMarker } from "./route";
import { LanguageMenu } from "../preferences";
import { Save, projectLink, canAlign } from "./save";
import { insert, glb } from "./files";
import { KitIcon } from "./thumbnail";

const tools = {
  select: MousePointer2,
  library: Layers3,
  terrain: Mountain,
  paint: Paintbrush,
  route: Flag,
  more: Settings2,
};
type Tool = keyof typeof tools;
const modes = { move: Move3d, rotate: Rotate3d, resize: Scaling };
const clone = (o: Piece, group: string | undefined, offset: Vec3) => ({
  ...o,
  id: key(),
  group,
  position: pointAt(o.position.x + offset.x, o.position.y + offset.y, o.position.z + offset.z),
});

export default function Editor({
  initial,
  user,
  limited,
  exit,
  open,
}: {
  open: (d: Draft) => void;
  initial: Draft;
  user: string;
  limited: boolean;
  exit: () => void;
}) {
  const w = useWords(),
    [d, set] = useState(initial),
    [past, before] = useState<Draft[]>([]),
    [future, after] = useState<Draft[]>([]);
  const p = d.manifest.studio,
    t = d.manifest.transform ?? IDENTITY_TRANSFORM;
  const [tool, panel] = useState<Tool>("select"),
    [ids, select] = useState<string[]>([]),
    [mode, transform] = useState<StageProps["mode"]>("move");
  const [marker, mark] = useState(""),
    [multi, groupSelect] = useState(false),
    [snap, step] = useState(0.5),
    [diagnostic, inspect] = useState(false),
    [top, view] = useState(false);
  const [focus, center] = useState({ at: p.world ? p.starts[0].position : pointAt(), zoom: 24 });
  const [kit, pick] = useState<Kit | "custom">("arch"),
    [assembly, keep] = useState<Piece[]>([]),
    [search, filter] = useState(""),
    [scatter, count] = useState(1),
    [area, spread] = useState(12);
  const [brush, draw] = useState<Stroke["tool"]>("raise"),
    [radius, size] = useState(4),
    [strength, power] = useState(0.6),
    [material, paint] = useState<Stroke["material"]>({ color: "#dfb780" });
  const [width, wide] = useState(1),
    [height, high] = useState(2),
    [sill, bottom] = useState(0);
  const [flight, fly] = useState<TestSession>(),
    [saving, save] = useState(false),
    [busy, wait] = useState(false),
    [status, write] = useState<Word>("pending"),
    [error, fail] = useState<Word>();
  const [preset, suggest] = useState(
    !p.world && !projectLink(d) && !d.scan && !p.objects.length && !p.strokes.length && !p.course,
  );
  const [title, name] = useState(d.manifest.name),
    file = useRef<HTMLInputElement>(null);
  const selected = p.objects.filter((o) => ids.includes(o.id)),
    active = selected.filter((o) => !o.locked),
    o = active[0] ?? selected[0],
    resize = active.length ? resizeFrame(active) : undefined;
  const terrain = useMemo(() => grid(p), [p]);
  const trouble = useCallback(() => fail("failed"), []);
  useEffect(() => {
    let stale = false;
    async function persist() {
      try {
        await remember(user, d);
        if (!stale) write("saved");
      } catch {
        if (!stale) write("storage");
      }
    }
    const timer = setTimeout(() => void persist(), 420);
    function flush() {
      if (!stale) void persist();
    }
    window.addEventListener("pagehide", flush);
    return () => {
      stale = true;
      clearTimeout(timer);
      window.removeEventListener("pagehide", flush);
    };
  }, [user, d]);
  useEffect(() => () => flight?.dispose(), [flight]);
  function commit(next: Draft) {
    const manifest = { ...next.manifest, spawn: next.manifest.studio.starts[0].position };
    try {
      validateMap(manifest);
    } catch {
      fail("limit");
      return;
    }
    before([...past.slice(-39), d]);
    after([]);
    write("pending");
    fail(undefined);
    set({ ...next, manifest, synced: false });
  }
  function update(data: Partial<MapProjectV3>) {
    commit({ ...d, manifest: { ...d.manifest, studio: { ...p, ...data } } });
  }
  function manifest(data: Partial<Draft["manifest"]>) {
    commit({ ...d, manifest: { ...d.manifest, ...data } });
  }
  function change(fn: (o: Piece) => Piece) {
    update({ objects: p.objects.map((v) => (ids.includes(v.id) ? fn(v) : v)) });
  }
  function edit(data: Partial<Piece>) {
    change((v) => (v.locked ? v : { ...v, ...data }));
  }
  function undo(redo = false) {
    const from = redo ? future : past,
      prev = from.at(-1);
    if (!prev) return;
    (redo ? before : after)([...(redo ? past : future), d]);
    (redo ? after : before)(from.slice(0, -1));
    set(restoreSnapshot(prev, d));
    name(prev.manifest.name);
    select([]);
    mark("");
    write("pending");
  }
  function switchTo(v: Tool) {
    suggest(false);
    panel(v);
    if (v !== "select") select([]);
    if (v !== "route") mark("");
  }
  function choose(id?: string, more = false) {
    const obj = p.objects.find((o) => o.id === id);
    if (!obj) {
      select([]);
      return;
    }
    const group = obj.group ? p.objects.filter((o) => o.group === obj.group).map((o) => o.id) : [obj.id];
    select(
      !(multi || more)
        ? group
        : ids.includes(obj.id)
          ? ids.filter((v) => !group.includes(v))
          : [...ids, ...group],
    );
  }
  function add(items: Piece[], focus = true) {
    update({ objects: [...p.objects, ...items] });
    if (focus) {
      select(items.map((o) => o.id));
      panel("select");
    }
  }
  function duplicate() {
    const group = selected.length > 1 ? key() : undefined;
    add(selected.map((o) => clone(o, group, pointAt(1, 1))));
  }
  function remove() {
    update({ objects: p.objects.filter((v) => v.locked || !ids.includes(v.id)) });
    select([]);
  }
  function hit(v: Vec3, id?: string, more?: boolean) {
    const round = (n: number) => (snap ? Math.round(n / snap) * snap : n),
      x = round(v.x),
      y = round(v.y),
      z = Math.max(terrain.at(x, y), v.z);
    if (tool === "library") {
      const points =
        scatter === 1 ? [{ x: 0, y: 0, yaw: 0 }] : distribute(p.seed + p.objects.length, scatter, area);
      const items = points.flatMap((s) => {
        const a = x + s.x,
          b = y + s.y,
          h = scatter === 1 ? z : terrain.at(a, b);
        if (kit !== "custom") return buildKit(kit, a, b, h, s.yaw);
        const origin = assembly[0].position,
          base = Math.min(...assembly.map((o) => o.position.z - o.dimensions.z / 2)),
          group = key();
        return assembly.map((o) => clone(o, group, pointAt(a - origin.x, b - origin.y, h - base)));
      });
      add(items, false);
    } else if (tool === "route" && marker) {
      const m = markers(p).find((m) => m.id === marker);
      if (m)
        update(
          moveMarker(p, m.id, {
            position: pointAt(x, y, z + ("height" in m ? Number(m.height) / 2 + 0.14 : 0.18)),
          }),
        );
    } else {
      switchTo("select");
      // Only materialize the selected item. The rest of the district stays streamed.
      if (p.world && id?.includes("/")) {
        const original = scenery(p, id.slice(0, id.lastIndexOf("/"))).find((o) => o.id === id);
        if (!original) return;
        const piece = { ...original, id: key() };
        update({ removed: [...(p.removed ?? []), id], objects: [...p.objects, piece] });
        select(multi || more ? [...ids, piece.id] : [piece.id]);
      } else choose(id, more);
    }
  }
  async function run(fn: () => Promise<void>, issue: Word = "failed") {
    wait(true);
    fail(undefined);
    try {
      await fn();
    } catch {
      fail(issue);
    } finally {
      wait(false);
    }
  }
  async function importFiles(files: File[]) {
    if (!files.length) return;
    const next = await insert(d, files, focus.at);
    if (next.id !== d.id) {
      if (!confirm(w("replace"))) return;
      await remember(user, d);
      await remember(user, next);
      open(next);
      return;
    }
    const items = next.manifest.studio.objects.slice(p.objects.length);
    commit(next);
    if (items.length) {
      select(items.map((o) => o.id));
      panel("select");
    } else if (next.assets.length > d.assets.length) {
      const texture = next.assets.at(-1)!.id;
      paint({ color: "#ffffff", texture });
      panel(o ? "select" : "paint");
    } else panel("more");
  }
  async function test() {
    if (startTest) fly(await startTest(d, limited));
  }
  function shortcut(e: KeyboardEvent) {
    if (
      (e.target instanceof HTMLElement && e.target.closest("input,textarea,select,dialog")) ||
      saving ||
      flight ||
      busy
    )
      return;
    const k = e.key.toLowerCase(),
      ctrl = e.ctrlKey || e.metaKey;
    if (ctrl && ["z", "y", "d", "s"].includes(k)) {
      e.preventDefault();
      if (k === "s") save(true);
      else if (k === "d") {
        if (o) duplicate();
      } else undo(k === "y" || e.shiftKey);
    } else if (k === "escape") {
      switchTo("select");
      select([]);
    } else if (o) {
      if (k === "delete" || k === "backspace") remove();
      if (k === "r") transform("rotate");
      if (k === "g") transform("move");
      if (k === "s") transform("resize");
      if (k === "f") center({ at: o.position, zoom: 8 });
    }
  }
  useEffect(() => {
    window.addEventListener("keydown", shortcut);
    return () => window.removeEventListener("keydown", shortcut);
  });
  if (flight)
    return (
      <>
        {flight.view}
        <button className="st-return" onClick={() => fly(undefined)}>
          <ArrowLeft size={16} />
          {w("return")}
        </button>
      </>
    );
  const brushTool = tool === "terrain" || tool === "paint",
    visible = tool !== "select" || !!o || multi;
  const icon = (k: Word, child: React.ReactNode, action: () => void, disabled = false) => (
    <button type="button" onClick={action} aria-label={w(k)} title={w(k)} disabled={disabled}>
      {child}
    </button>
  );
  const importButton = (
    <button onClick={() => file.current?.click()}>
      <Upload />
      {w("file")}
    </button>
  );
  function generate(change: Partial<MapProjectV3>) {
    const next = { ...p, ...change },
      g = grid(next);
    update({
      ...change,
      starts: p.starts.map((s) => ({
        ...s,
        position: { ...s.position, z: g.at(s.position.x, s.position.y) + 0.18 },
      })),
    });
  }
  return (
    <main className="st st-editor" id="main">
      <header>
        {icon("back", <ArrowLeft />, () => {
          void remember(user, d)
            .then(exit)
            .catch(() => {
              write("storage");
              if (confirm(w("discard"))) exit();
            });
        })}
        <div className="st-title">
          <input
            aria-label={w("name")}
            maxLength={100}
            value={title}
            onChange={(e) => name(e.target.value)}
            onBlur={() => {
              if (title.trim() && title.trim() !== d.manifest.name) manifest({ name: title.trim() });
              else name(d.manifest.name);
            }}
          />
          <small role="status">
            {status === "saved" && <Check />}
            {w(status)}
          </small>
        </div>
        {icon("undo", <Undo2 />, () => undo(), !past.length)}
        {icon("redo", <Redo2 />, () => undo(true), !future.length)}
        {startTest && <button aria-label={w("test")} onClick={() => run(test)}>
          <Play />
          <span>{w("test")}</span>
        </button>}
        <button aria-label={w("save")} className="primary" onClick={() => save(true)}>
          <CloudUpload />
          <span>{w("save")}</span>
        </button>
      </header>
      <section className="st-space" aria-label={w("build")}>
        <Stage
          d={d}
          ids={ids}
          mode={mode}
          snap={snap}
          diagnostic={diagnostic}
          top={top}
          focus={focus}
          brush={
            brushTool ? { tool: tool === "paint" ? "paint" : brush, radius, strength, material } : undefined
          }
          painting={(stroke) => update({ strokes: [...p.strokes, stroke] })}
          hit={hit}
          selectMarker={(m) => {
            switchTo("route");
            mark(m.id);
          }}
          change={(delta) => change((v) => changed(v, o.position, delta))}
          fail={trouble}
        />
      </section>
      <nav aria-label={w("tools")}>
        {(Object.keys(tools) as Tool[]).map((k) => {
          const Icon = tools[k];
          return (
            <button
              key={k}
              aria-pressed={tool === k}
              onClick={() => {
                switchTo(k);
                if (k === "select") groupSelect(!multi);
              }}
            >
              <Icon />
              {w(k)}
            </button>
          );
        })}
      </nav>
      <div className="st-view">
        {icon(top ? "perspective" : "top", <Grid3X3 />, () => view(!top))}
        {icon("reset", <Crosshair />, () => center({ at: p.starts[0].position, zoom: 24 }))}
        <button aria-label={w("file")} title={w("file")} onClick={() => file.current?.click()}>
          <FolderOpen />
        </button>
      </div>
      <input
        hidden
        ref={file}
        type="file"
        multiple
        accept=".glb,.gltf,.bin,.png,.jpg,.jpeg,.splat,.obj,.json,.wav,.webp"
        onChange={(e) => {
          const files = Array.from(e.target.files ?? []);
          e.target.value = "";
          void run(() => importFiles(files));
        }}
      />
      {!visible && preset && !p.objects.length ? (
        <div className="st-presets">
          <small>{w("preset")}</small>
          {(["empty", "hangar", "house", "valley"] as const).map((k) => (
            <button
              key={k}
              onClick={() => {
                suggest(false);
                if (k === "valley") {
                  generate({ relief: "valley", span: 320 });
                  center({ at: pointAt(), zoom: 95 });
                } else if (k !== "empty") {
                  add(buildKit(k, 0, 0, 0), false);
                  center({ at: pointAt(), zoom: k === "hangar" ? 39 : 22 });
                }
              }}
            >
              {w(k)}
            </button>
          ))}
        </div>
      ) : (
        !visible && <footer>{w("guidance")}</footer>
      )}
      {visible && (
        <aside key={tool}>
          <div className="st-head">
            <b>
              {w(tool === "select" ? "detail" : tool)} {selected.length > 1 && "· " + selected.length}
            </b>
            {icon("back", <ChevronDown />, () => {
              groupSelect(false);
              select([]);
              switchTo("select");
            })}
          </div>
          {tool === "library" && (
            <>
              <input
                type="search"
                placeholder={w("search")}
                aria-label={w("search")}
                value={search}
                onChange={(e) => filter(e.target.value)}
              />
              <small>{w("place")}</small>
              <div className="st-kits">
                {kits
                  .filter((k) => w(k).toLowerCase().includes(search.toLowerCase()))
                  .map((k) => (
                    <button key={k} aria-pressed={kit === k} onClick={() => pick(k)}>
                      <KitIcon kind={k} />
                      {w(k)}
                    </button>
                  ))}
              </div>
              {!!assembly.length && (
                <button aria-pressed={kit === "custom"} onClick={() => pick("custom")}>
                  {w("custom")}
                </button>
              )}
              {importButton}
              <small>{w("formats")}</small>
              <details>
                <summary>
                  {w("scatter")} · {scatter}
                </summary>
                <div className="st-row">
                  <Field label={w("count")} value={scatter} min={1} max={100} step={1} on={count} />
                  <Field label={w("radius")} value={area} min={1} max={120} on={spread} />
                </div>
              </details>
            </>
          )}
          {brushTool && (
            <>
              {tool === "terrain" ? (
                <>
                  <div className="st-wrap">
                    {brushes.slice(0, 4).map((b) => (
                      <button key={b} aria-pressed={brush === b} onClick={() => draw(b)}>
                        {w(b)}
                      </button>
                    ))}
                  </div>
                  <label>
                    {w("relief")}
                    <select
                      disabled={!!p.world}
                      value={p.relief}
                      onChange={(e) => generate({ relief: e.target.value as MapProjectV3["relief"] })}
                    >
                      {(["flat", "hills", "valley", "mountains", "none"] as const).map((v) => (
                        <option value={v} key={v}>
                          {w(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!p.world && (
                    <div className="st-row">
                      <Field
                        label={w("size")}
                        value={p.span}
                        min={10}
                        max={4000}
                        on={(span) => generate({ span })}
                      />
                      <Field
                        label={w("seed")}
                        value={p.seed}
                        min={0}
                        step={1}
                        max={9999999}
                        on={(seed) => generate({ seed })}
                      />
                    </div>
                  )}
                </>
              ) : (
                <>
                  <Materials d={d} value={material} on={(v) => paint({ ...material, ...v })} />
                  {importButton}
                </>
              )}
              <label>
                {w("radius")} · {radius}
                <input
                  type="range"
                  min={0.5}
                  step={0.5}
                  max={p.span / 4}
                  value={radius}
                  onChange={(e) => size(+e.target.value)}
                />
              </label>
              <label>
                {w("strength")} · {strength}
                <input
                  type="range"
                  min={0.05}
                  step={0.05}
                  max={tool === "terrain" ? 4 : 1}
                  value={strength}
                  onChange={(e) => power(+e.target.value)}
                />
              </label>
            </>
          )}
          {tool === "select" && (
            <>
              <button aria-pressed={multi} onClick={() => groupSelect(!multi)}>
                {w("multi")}
              </button>
              {o && (
                <>
                  <div className="st-row">
                    {(Object.keys(modes) as (keyof typeof modes)[]).map((k) => {
                      const Icon = modes[k];
                      return (
                        <button
                          aria-label={w(k)}
                          title={w(k)}
                          key={k}
                          aria-pressed={k === mode}
                          onClick={() => transform(k)}
                        >
                          <Icon />
                        </button>
                      );
                    })}
                    {icon("focus", <Crosshair />, () =>
                      center({ at: o.position, zoom: Math.max(7, o.dimensions.x * 1.6) }),
                    )}
                  </div>
                  <div className="st-row">
                    {icon("duplicate", <Copy />, duplicate)}
                    {icon("remove", <Trash2 />, remove, o.locked)}
                    <button onClick={() => change((v) => ({ ...v, locked: !o.locked }))}>
                      {w(o.locked ? "unlock" : "lock")}
                    </button>
                    {selected.length > 1 && (
                      <button
                        onClick={() => {
                          edit({ group: o.group ? undefined : key() });
                          select([o.id]);
                        }}
                      >
                        {w(o.group ? "split" : "group")}
                      </button>
                    )}
                  </div>
                  <XYZ
                    label="position"
                    value={o.position}
                    on={(pos) =>
                      change((v) =>
                        v.locked
                          ? v
                          : {
                              ...v,
                              position: pointAt(
                                v.position.x + pos.x - o.position.x,
                                v.position.y + pos.y - o.position.y,
                                v.position.z + pos.z - o.position.z,
                              ),
                            },
                      )
                    }
                  />
                  <XYZ
                    label="size"
                    min={0.005}
                    max={2000}
                    value={o.dimensions}
                    on={(s) => {
                      if (!resize) return;
                      const scale = resize.constrain(new Vector3().copy(s).divide(o.dimensions));
                      change((v) => changed(v, o.position, { move: pointAt(), scale }));
                    }}
                  />
                  {resize?.uniform && <small>{w("uniform")}</small>}
                  <XYZ
                    label="rotation"
                    min={-360}
                    max={360}
                    value={pointAt(o.roll, o.pitch, o.yaw)}
                    on={(s) => change(orientSelection(o, s))}
                  />
                  <Materials d={d} value={o} on={edit} />
                  <label>
                    {w("collisions")}
                    <select
                      value={o.collision}
                      onChange={(e) => edit({ collision: e.target.value as Piece["collision"] })}
                    >
                      {(["shape", "box", "mesh", "none"] as const).map((v) => (
                        <option key={v} value={v} disabled={v === "mesh" && selected.some((s) => !s.hull)}>
                          {w(v)}
                        </option>
                      ))}
                    </select>
                  </label>
                  {selected.length === 1 && !o.locked && (o.kind === "box" || o.hull) && (
                    <details>
                      <summary>{w("cut")}</summary>
                      <div className="st-row">
                        <Field label={w("width")} value={width} min={0.1} on={wide} />
                        <Field label={w("height")} value={height} min={0.1} on={high} />
                        <Field label={w("sill")} value={sill} min={0} on={bottom} />
                      </div>
                      <button
                        onClick={() =>
                          run(async () => edit(await opening(o, width, height, sill)), "cutError")
                        }
                      >
                        {w("apply")}
                      </button>
                    </details>
                  )}
                  <button
                    onClick={() => {
                      keep(selected);
                      pick("custom");
                      switchTo("library");
                    }}
                  >
                    {w("keep")}
                  </button>
                </>
              )}
            </>
          )}
          {tool === "route" && (
            <Route
              p={p}
              selected={marker}
              select={mark}
              update={update}
              focus={(m) => center({ at: m.position, zoom: 9 })}
            />
          )}
          {tool === "more" && (
            <>
              <LanguageMenu inline />
              {projectLink(d)}
              {p.source && (
                <p>
                  {w("source")} · {p.source.author} · {p.source.license}
                </p>
              )}
              {importButton}
              <small>{w("formats")}</small>
              <details>
                <summary>{w("atmosphere")}</summary>
                <div className="st-row">
                  <Field
                    label={w("hour")}
                    value={p.atmosphere.hour}
                    min={0}
                    max={24}
                    on={(hour) => update({ atmosphere: { ...p.atmosphere, hour } })}
                  />
                  <label>
                    {w("sky")}
                    <input
                      type="color"
                      value={p.atmosphere.sky}
                      onChange={(e) => update({ atmosphere: { ...p.atmosphere, sky: e.target.value } })}
                    />
                  </label>
                </div>
                <label>
                  {w("fog")}
                  <input
                    type="range"
                    min={0}
                    max={0.08}
                    step={0.001}
                    value={p.atmosphere.fog}
                    onChange={(e) => update({ atmosphere: { ...p.atmosphere, fog: +e.target.value } })}
                  />
                </label>
                <label>
                  <input
                    type="checkbox"
                    checked={p.atmosphere.water !== undefined}
                    onChange={(e) =>
                      update({ atmosphere: { ...p.atmosphere, water: e.target.checked ? -1 : undefined } })
                    }
                  />
                  {w("water")}
                </label>
                {p.atmosphere.water !== undefined && (
                  <Field
                    value={p.atmosphere.water}
                    label={w("height")}
                    on={(water) => update({ atmosphere: { ...p.atmosphere, water } })}
                  />
                )}
              </details>
              <details>
                <summary>{w("scan")}</summary>
                <Field
                  label={w("scale")}
                  value={t.scale}
                  min={0.001}
                  max={100}
                  on={(scale) => manifest({ transform: { ...t, scale } })}
                />
                <XYZ
                  label="position"
                  value={t.offset}
                  on={(offset) => manifest({ transform: { ...t, offset } })}
                />
                <XYZ
                  label="rotation"
                  value={t.rotation}
                  on={(rotation) => manifest({ transform: { ...t, rotation } })}
                />
                {d.manifest.mesh && (
                  <button onClick={() => manifest({ mesh: undefined, softwareMesh: undefined })}>
                    {w("remove")} · OBJ
                  </button>
                )}
                {canAlign && <Link href="/create?align=1">{w("legacy")}</Link>}
              </details>
              <details>
                <summary>
                  {w("objects")} · {p.objects.length}
                </summary>
                {p.objects.map((v, i) => (
                  <button
                    key={v.id}
                    onClick={() => {
                      panel("select");
                      select([v.id]);
                      center({ at: v.position, zoom: 9 });
                    }}
                  >
                    {i + 1} · {v.name || w(v.kind === "asset" ? "file" : v.kind)}
                  </button>
                ))}
              </details>
              <details>
                <summary>{w("export")}</summary>
                <div className="st-row">
                  <button onClick={() => run(() => glb(d))}>GLB</button>
                  <button onClick={() => run(() => backup(d))}>JSON</button>
                </div>
                <small>{w("glb")}</small>
              </details>
            </>
          )}
          {["more", "library", "select", "route"].includes(tool) && (
            <>
              <Field label={w("snap")} value={snap} min={0} max={20} on={step} />
              <label>
                <input type="checkbox" checked={diagnostic} onChange={(e) => inspect(e.target.checked)} />
                {w("collisions")}
              </label>
            </>
          )}
        </aside>
      )}
      {busy && (
        <div className="st-wait" role="status">
          {w("loading")}
        </div>
      )}
      {error && (
        <button className="st-error" role="alert" onClick={() => fail(undefined)}>
          {w(error)}
          <X />
        </button>
      )}
      {saving && (
        <Save
          d={d}
          close={() => save(false)}
          saved={(next) => {
            set(next);
            save(false);
            before([]);
            after([]);
            write("pending");
            panel("more");
          }}
        />
      )}
    </main>
  );
}
