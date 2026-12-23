"use client";
import { useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { Copy, Grid2X2, Plus, SlidersHorizontal, Trash2, RectangleGoggles } from "lucide-react";
import {
  builtins,
  presets,
  selected,
  profileLimit,
  settingsSchema,
  instruments,
  place,
  nearest,
  canPlace,
  type Instrument,
  type Profile,
  type Item,
} from "../modules/osd/profiles";
import { sample } from "../modules/osd/telemetry";
import { Button } from "@flyground/editor/components/ui/button";
import { Dialog, DialogContent, DialogTrigger, DialogTitle, DialogDescription } from "@flyground/editor/components/ui/dialog";
import { EditingHint } from "@/platform/osd";
import type { OsdStore } from "./use-osd";
import { OsdDisplay, labels } from "./osd-display";
import { OsdPreview } from "./osd-preview";

type Props = { store: OsdStore; shortcut?: boolean; onOpenChange?: (open: boolean) => void };
export function OsdButton({ store, shortcut, onOpenChange }: Props) {
  const t = useTranslations();
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (!shortcut) return;
    const show = () => {
      if (location.hash === "#goggles") setOpen(true);
    };
    show();
    window.addEventListener("hashchange", show);
    return () => window.removeEventListener("hashchange", show);
  }, [shortcut]);
  function change(value: boolean) {
    if (shortcut && !value && location.hash === "#goggles")
      history.replaceState(null, "", location.pathname + location.search);
    setOpen(value);
    onOpenChange?.(value);
  }
  return (
    <Dialog
      open={open}
      onOpenChange={(value) => {
        if (!store.saving) change(value);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" className="osd-open" variant="outline" id={shortcut ? "goggles" : undefined}>
          <RectangleGoggles />
          {t("osdTitle")}
        </Button>
      </DialogTrigger>
      {open && (
        <DialogContent className="osd-dialog" showCloseButton={!store.saving}>
          <div className="osd-head">
            <DialogTitle>{t("osdTitle")}</DialogTitle>
            <DialogDescription>{t("osdShared")}</DialogDescription>
          </div>
          {store.loaded ? (
            <Editor store={store} close={() => change(false)} />
          ) : (
            <p role="status">{t("loadingPreferences")}</p>
          )}
        </DialogContent>
      )}
    </Dialog>
  );
}

function Range({
  label,
  value,
  onChange,
  min = 0,
  max = 100,
  disabled,
}: {
  label: string;
  value: number;
  onChange: (n: number) => void;
  min?: number;
  max?: number;
  disabled?: boolean;
}) {
  return (
    <label className="osd-range">
      <span>{label}</span>
      <input
        type="range"
        min={min}
        max={max}
        aria-label={label}
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.valueAsNumber)}
      />
      <span>{value}%</span>
    </label>
  );
}
const controls = {
  quality: "osdQuality",
  brightness: "osdBrightness",
  contrast: "osdContrast",
  saturation: "osdSaturation",
  sharpness: "osdSharpness",
  grain: "osdGrain",
  interference: "osdInterference",
} as const;
function Editor({ store, close }: { store: OsdStore; close: () => void }) {
  const t = useTranslations();
  const [draft, setDraft] = useState(store.settings);
  const [signal, setSignal] = useState(100);
  const [layout, setLayout] = useState(false);
  const [selection, select] = useState<Instrument>();
  const [confirm, setConfirm] = useState(false);
  const [error, setError] = useState<"osdChanged" | "osdFailed" | "osdInvalid">();
  const [blocked, setBlocked] = useState(false);
  const p = selected(draft);
  const custom = draft.custom.includes(p);
  const editable = custom && store.canEdit && !store.offline;
  const item = p.items.find((i) => i.kind === selection);
  const name = (type: Profile["type"]) => t(type === "digital" ? "osdDji" : "osdTbs");
  function activate(id: string) {
    setDraft({ ...draft, active: id });
    select(undefined);
    setBlocked(false);
    setConfirm(false);
  }
  function update(patch: Partial<Profile>) {
    if (!editable) return;
    setDraft((current) => ({
      ...current,
      custom: current.custom.map((profile) => (profile.id === p.id ? { ...profile, ...patch } : profile)),
    }));
  }
  function create(copy: boolean) {
    const base = copy ? p : presets[p.type];
    const profile = {
      ...base,
      id: crypto.randomUUID(),
      name: copy
        ? (base.name || name(base.type)).slice(0, 42) + " (2)"
        : t("osdNewName", { n: draft.custom.length + 1 }),
    };
    setDraft({ ...draft, active: profile.id, custom: [...draft.custom, profile] });
    select(undefined);
    setBlocked(false);
    setConfirm(false);
  }
  function remove() {
    setDraft({ ...draft, custom: draft.custom.filter((profile) => profile.id !== p.id), active: p.type });
    select(undefined);
    setConfirm(false);
    setBlocked(false);
  }
  function move(candidate: Item) {
    const valid = canPlace(p.items, candidate);
    setBlocked(!valid);
    if (valid) update({ items: p.items.map((i) => (i.kind === candidate.kind ? candidate : i)) });
  }
  function toggle(kind: Instrument, enabled: boolean) {
    const next = enabled
      ? nearest(p.items, presets[p.type].items.find((i) => i.kind === kind) ?? place(kind, 14, 6))
      : undefined;
    setBlocked(enabled && !next);
    if (enabled && !next) return;
    select(next?.kind);
    update({ items: next ? [...p.items, next] : p.items.filter((i) => i.kind !== kind) });
  }
  async function save() {
    const result = settingsSchema.safeParse(draft);
    if (!result.success) {
      setError("osdInvalid");
      return;
    }
    try {
      await store.save(result.data);
      close();
    } catch (e) {
      setError((e as { status?: number }).status === 409 ? "osdChanged" : "osdFailed");
    }
  }
  const editing = editable && layout ? { selected: selection, select, move } : undefined;
  const values = {
    ...sample,
    signal: signal / 100,
    warning:
      signal < 17 ? t("signalCritical") : signal < 50 ? t("weakSignal") : layout ? t("osdWarnings") : "",
  };
  return (
    <>
      <div className="osd-workspace" aria-busy={store.saving} inert={store.saving}>
        <section className="osd-monitor">
          <div className="osd-frame">
            <OsdPreview profile={p} signal={signal / 100} />
            <OsdDisplay profile={p} values={values} editing={editing} preview />
          </div>
          <Range label={t("osdTestSignal")} value={signal} onChange={setSignal} />
          <p className="osd-help" aria-live="polite">
            {editing ? (blocked ? t("osdBlocked") : t("osdMove")) : t("osdSample")}
          </p>
          {editing && item && (
            <div className="osd-item-settings">
              <strong>{t(labels[item.kind])}</strong>
              <Range
                label={t("osdSize")}
                value={item.size}
                min={70}
                max={135}
                onChange={(size) => move({ ...item, size })}
              />
              <Range
                label={t("osdOpacity")}
                value={item.opacity}
                min={20}
                onChange={(opacity) => move({ ...item, opacity })}
              />
            </div>
          )}
        </section>
        <section className="osd-options">
          <label className="osd-field">
            {t("osdActive")}
            <select value={draft.active} onChange={(e) => activate(e.target.value)}>
              {builtins.map((k) => (
                <option key={k} value={k}>
                  {name(k)}
                </option>
              ))}
              {draft.custom.map((profile) => (
                <option key={profile.id} value={profile.id}>
                  {profile.name || t("osdName")}
                </option>
              ))}
            </select>
          </label>
          <label className="osd-check">
            <input
              type="checkbox"
              checked={draft.start}
              disabled={store.offline}
              onChange={(e) => setDraft({ ...draft, start: e.target.checked })}
            />
            {t("osdStart")}
          </label>
          {store.offline ? (
            <p role="status">
              {t("osdOffline")}{" "}
              <button className="osd-link" onClick={store.refresh}>
                {t("osdReload")}
              </button>
            </p>
          ) : !store.canEdit ? (
            <EditingHint />
          ) : (
            <div className="osd-tools">
              {draft.custom.length < profileLimit ? (
                <>
                  <Button variant="secondary" onClick={() => create(false)}>
                    <Plus />
                    {t("osdCreate")}
                  </Button>
                  <Button variant="outline" onClick={() => create(true)}>
                    <Copy />
                    {t("duplicate")}
                  </Button>
                </>
              ) : (
                <span>{t("osdLimit", { n: profileLimit })}</span>
              )}
              {custom && (
                <Button
                  size="icon"
                  aria-label={t("osdDelete")}
                  title={t("osdDelete")}
                  variant="ghost"
                  onClick={() => setConfirm(true)}
                >
                  <Trash2 />
                </Button>
              )}
            </div>
          )}
          {confirm && (
            <div role="alert">
              <p>{t("osdConfirm", { name: p.name })}</p>
              <Button variant="destructive" onClick={remove}>
                {t("osdDelete")}
              </Button>
              <Button variant="ghost" onClick={() => setConfirm(false)}>
                {t("cancel")}
              </Button>
            </div>
          )}
          {editable && (
            <label className="osd-field">
              {t("osdName")}
              <input value={p.name} maxLength={48} onChange={(e) => update({ name: e.target.value })} />
            </label>
          )}
          {editable ? (
            <div className="osd-switch">
              {builtins.map((type) => (
                <button
                  key={type}
                  aria-pressed={p.type === type}
                  onClick={() => {
                    if (type !== p.type) update({ ...presets[type], id: p.id, name: p.name, items: p.items });
                  }}
                >
                  {t(type === "digital" ? "osdDigital" : "osdAnalog")}
                </button>
              ))}
            </div>
          ) : (
            <p className="osd-help">
              {t(p.type === "digital" ? "osdDigitalDescription" : "osdAnalogDescription")}
            </p>
          )}
          <div className="osd-switch">
            <button aria-pressed={!layout} onClick={() => setLayout(false)}>
              <SlidersHorizontal />
              {t("osdPicture")}
            </button>
            <button aria-pressed={layout} onClick={() => setLayout(true)}>
              <Grid2X2 />
              {t("osdLayout")}
            </button>
          </div>
          <fieldset disabled={!editable}>
            {layout ? (
              <>
                <div className="osd-instruments">
                  {instruments.map((kind) => {
                    const checked = p.items.some((i) => i.kind === kind);
                    return (
                      <div key={kind} data-active={checked && selection === kind}>
                        <input
                          aria-label={t(labels[kind])}
                          type="checkbox"
                          checked={checked}
                          onChange={(e) => toggle(kind, e.target.checked)}
                        />
                        <button onClick={() => (checked ? select(kind) : toggle(kind, true))}>
                          {t(labels[kind])}
                        </button>
                      </div>
                    );
                  })}
                </div>
                {editable && (
                  <Button
                    variant="outline"
                    onClick={() => {
                      update({ items: presets[p.type].items });
                      select(undefined);
                      setBlocked(false);
                    }}
                  >
                    {t("osdReset")}
                  </Button>
                )}
              </>
            ) : (
              <>
                {p.type === "digital" && (
                  <label className="osd-check">
                    <input
                      type="checkbox"
                      checked={p.auto}
                      onChange={(e) => update({ auto: e.target.checked })}
                    />
                    {t("osdAuto")}
                  </label>
                )}
                {(Object.keys(controls) as (keyof typeof controls)[]).map((key) => {
                  if (p.type === "digital" && (key === "grain" || key === "interference")) return null;
                  return (
                    <Range
                      label={t(controls[key])}
                      key={key}
                      value={p[key]}
                      onChange={(value) => update({ [key]: value })}
                      disabled={
                        p.type === "digital" && p.auto && (key === "brightness" || key === "contrast")
                      }
                    />
                  );
                })}
              </>
            )}
          </fieldset>
        </section>
      </div>
      <footer className="osd-footer">
        {error && (
          <p role="alert">
            {t(error)}{" "}
            {error === "osdChanged" && (
              <button className="osd-link" onClick={store.refresh}>
                {t("osdReload")}
              </button>
            )}
          </p>
        )}
        <Button variant="ghost" disabled={store.saving} onClick={close}>
          {t("cancel")}
        </Button>
        <Button disabled={store.saving || store.offline || confirm} onClick={save}>
          {t(store.saving ? "osdSaving" : "osdSave")}
        </Button>
      </footer>
    </>
  );
}
