import { ArrowDown, ArrowUp, Crosshair, Trash2 } from "lucide-react";
import { course, key, type MapProjectV3, type Marker, type Gate } from "@/modules/studio/project";
import { Field, XYZ } from "./fields";
import { useWords } from "./words";

export function markers(p: MapProjectV3) {
  const c = p.course;
  return [...p.starts, ...(c ? [c.start, ...c.gates, c.finish] : [])];
}
export function moveMarker(p: MapProjectV3, id: string, patch: Partial<Gate>) {
  const change = <T extends Marker>(v: T) => (v.id === id ? { ...v, ...patch } : v),
    c = p.course;
  return {
    ...p,
    starts: p.starts.map(change),
    course: c && { ...c, start: change(c.start), gates: c.gates.map(change), finish: change(c.finish) },
  };
}
export function Route({
  p,
  selected,
  select,
  update,
  focus,
}: {
  p: MapProjectV3;
  selected: string;
  select: (id: string) => void;
  update: (v: Partial<MapProjectV3>) => void;
  focus: (v: Marker) => void;
}) {
  const w = useWords(),
    c = p.course,
    marker = markers(p).find((m) => m.id === selected),
    gate = c && [...c.gates, c.finish].find((m) => m.id === selected);
  const index = c?.gates.findIndex((m) => m.id === selected) ?? -1;
  function button(m: Marker, title: string) {
    return (
      <button aria-pressed={m.id === selected} key={m.id} onClick={() => select(m.id)}>
        {title}
      </button>
    );
  }
  function start() {
    const m = { ...p.starts[0], id: key() };
    update({ starts: [...p.starts, m] });
    select(m.id);
  }
  function add() {
    if (!c) return;
    const m = { ...c.finish, id: key() };
    update({ course: { ...c, gates: [...c.gates, m] } });
    select(m.id);
  }
  function reorder(i: number) {
    if (!c) return;
    const gates = c.gates.slice();
    gates.splice(i, 0, ...gates.splice(index, 1));
    update({ course: { ...c, gates } });
  }
  const change = (patch: Partial<Gate>) => update(moveMarker(p, selected, patch));
  return (
    <>
      <div className="st-wrap">
        {p.starts.map((m, i) => button(m, w("spawn") + " " + (i + 1)))}
        <button onClick={start}>+ {w("spawn")}</button>
      </div>
      {!c ? (
        <button
          className="primary"
          onClick={() => {
            const c = course(p.starts[0].position);
            update({ course: c });
            select(c.start.id);
          }}
        >
          {w("addRace")}
        </button>
      ) : (
        <>
          <div className="st-row">
            <Field
              label={w("laps")}
              value={c.laps}
              min={1}
              max={20}
              step={1}
              on={(laps) => update({ course: { ...c, laps } })}
            />
            <button onClick={add}>+ {w("gate")}</button>
          </div>
          <div className="st-wrap">
            {button(c.start, w("start"))}
            {c.gates.map((m, i) => button(m, w("gate") + " " + (i + 1)))}
            {button(c.finish, w("finish"))}
          </div>
          {index >= 0 && (
            <div className="st-row">
              <span>{w("order")}</span>
              <button aria-label={w("previous")} disabled={!index} onClick={() => reorder(index - 1)}>
                <ArrowUp />
              </button>
              <button
                aria-label={w("next")}
                disabled={index === c.gates.length - 1}
                onClick={() => reorder(index + 1)}
              >
                <ArrowDown />
              </button>
            </div>
          )}
        </>
      )}
      {marker && (
        <>
          <small>{w("place")}</small>
          <XYZ label="position" value={marker.position} on={(position) => change({ position })} />
          <div className="st-row">
            <Field
              label={w("rotation")}
              min={-360}
              max={360}
              value={marker.yaw}
              on={(yaw) => change({ yaw })}
            />
            {gate && (
              <Field
                label={w("angleGate")}
                min={-180}
                max={180}
                value={gate.pitch}
                on={(pitch) => change({ pitch })}
              />
            )}
          </div>
          {gate && (
            <div className="st-row">
              <Field label={w("width")} value={gate.width} min={0.1} on={(width) => change({ width })} />
              <Field label={w("height")} value={gate.height} min={0.1} on={(height) => change({ height })} />
            </div>
          )}
          <div className="st-row">
            <button onClick={() => focus(marker)}>
              <Crosshair />
              {w("focus")}
            </button>
            {((p.starts.includes(marker) && p.starts.length > 1) || index >= 0) && (
              <button
                aria-label={w("remove")}
                onClick={() => {
                  update({
                    starts: p.starts.filter((m) => m !== marker),
                    course: c && { ...c, gates: c.gates.filter((m) => m !== marker) },
                  });
                  select("");
                }}
              >
                <Trash2 />
              </button>
            )}
          </div>
        </>
      )}
      {c && (
        <button
          onClick={() => {
            update({ course: undefined });
            select("");
          }}
        >
          {w("dropRace")}
        </button>
      )}
    </>
  );
}
