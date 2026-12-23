"use client";
import { Check, ChevronsUpDown, Search, TriangleAlert } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { describeAircraft, findAircraft } from "../modules/drones/discovery";
import type { DroneBuild } from "../modules/drones/schema";
import { listBuilds, listFavorites } from "@/modules/drones/storage";
import { prepareChase, visualFor } from "@/modules/drones/visual";
import { AircraftImage } from "./aircraft-detail";
import { HangarBench } from "./hangar-bench";
import { Button } from "@flyground/editor/components/ui/button";
import { DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@flyground/editor/components/ui/dialog";
import type { FlightSession } from "./use-flight-session";
export function AircraftButton({ session, open }: { session: FlightSession; open: () => void }) {
  const tr = useTranslations();
  const build = session.selectedBuild;
  return (
    <button
      type="button"
      className="aircraft-switch"
      disabled={session.running || session.recording || !!session.unsavedReplay}
      aria-haspopup="dialog"
      onClick={open}
    >
      <AircraftImage item={describeAircraft(build)} />
      <span>
        <small>{tr("chooseDrone")}</small>
        <strong title={build.profile.name}>{build.profile.name}</strong>
      </span>
      {visualFor(build.profile)?.unavailable && (
        <span role="status" title={tr("appearanceUnavailable")} className="model-warning">
          <TriangleAlert size={18} />
          <span className="sr-only">{tr("appearanceUnavailable")}</span>
        </span>
      )}
      <ChevronsUpDown size={18} />
    </button>
  );
}
export function FlightAircraft({ session, close }: { session: FlightSession; close: () => void }) {
  const tr = useTranslations();
  const [chosen, setChosen] = useState(session.selectedBuild);
  const shared = visualFor(session.selectedBuild.profile)?.resourceId;
  const groups = shared
    ? (["sharedDrone", "myAircraft", "catalog", "favorites"] as const)
    : (["myAircraft", "catalog", "favorites"] as const);
  const [group, setGroup] = useState<(typeof groups)[number]>(
    shared ? "sharedDrone" : chosen.id.startsWith("local-") ? "myAircraft" : "catalog",
  );
  const [mine, setMine] = useState<DroneBuild[]>(),
    [favorites, setFavorites] = useState<string[]>([]);
  const [q, setQ] = useState(""),
    [busy, setBusy] = useState(false),
    [error, setError] = useState(false);
  const abort = useRef<AbortController | null>(null);
  useEffect(() => {
    let active = true;
    void listBuilds()
      .then((rows) => {
        if (active) setMine(rows.filter((b) => !b.needsReview));
      })
      .catch(() => {
        if (active) setMine([]);
      });
    void listFavorites()
      .then((ids) => {
        if (active) setFavorites(ids);
      })
      .catch(() => {});
    return () => {
      active = false;
      abort.current?.abort();
    };
  }, []);
  const items = useMemo(() => {
    const source =
      group === "sharedDrone"
        ? [session.selectedBuild]
        : group === "myAircraft"
          ? (mine ?? [])
          : group === "favorites"
            ? [...(mine ?? []), ...session.aircraft].filter((b) => favorites.includes(b.id))
            : session.aircraft;
    if (!q) return source;
    return findAircraft(source.map(describeAircraft), { q }, favorites).map((item) => item.build);
  }, [session.aircraft, session.selectedBuild, q, favorites, mine, group]);
  const selected = items.find((b) => b.id === chosen.id) ?? items[0];
  async function confirm() {
    if (!selected || busy || session.running || session.recording || session.unsavedReplay) return;
    setBusy(true);
    setError(false);
    const request = new AbortController();
    abort.current = request;
    try {
      // A fresh hangar read may return updated settings and a different
      // appearance for the same aircraft ID. Apply the exact previewed build.
      if (selected !== session.selectedBuild || visualFor(selected.profile)?.unavailable) {
        await prepareChase(selected.profile, selected.camera.tilt, request.signal);
        if (request.signal.aborted) return;
        session.chooseBuild(selected);
      }
      close();
    } catch {
      if (!request.signal.aborted) {
        setError(true);
        setBusy(false);
      }
    }
  }
  return (
    <DialogContent className="picker-dialog">
      <DialogHeader>
        <DialogTitle>{tr("chooseDrone")}</DialogTitle>
        <DialogDescription>{tr("pickerInfo")}</DialogDescription>
      </DialogHeader>
      <div className="picker-tools">
        <div>
          {groups.map((key) => (
            <button
              type="button"
              key={key}
              aria-pressed={group === key}
              onClick={() => {
                setGroup(key);
                setQ("");
              }}
            >
              {tr(key)}
            </button>
          ))}
        </div>
        <label>
          <Search size={17} />
          <input
            aria-label={tr("findAircraft")}
            placeholder={tr("brandModelOrUse")}
            value={q}
            type="search"
            maxLength={100}
            onKeyDown={(e) => {
              if (e.key === "Enter" && !e.nativeEvent.isComposing) void confirm();
            }}
            onChange={(e) => setQ(e.target.value)}
          />
        </label>
      </div>
      {group === "myAircraft" && !mine ? (
        <div className="skeleton bench-loading" />
      ) : selected ? (
        <HangarBench compact items={items} selected={selected} change={setChosen}>
          <Button type="button" disabled={busy} onClick={confirm}>
            <Check />
            {busy ? tr("preparingAircraft") : tr("useDrone")}
          </Button>
          {error && <p role="alert">{tr("flightModelError")}</p>}
        </HangarBench>
      ) : (
        <div className="picker-empty">
          <p>
            {tr(q ? "noMatchingAircraft" : group === "favorites" ? "noFavoritesYet" : "noSavedAircraftYet")}
          </p>
          <Button
            variant="secondary"
            onClick={() => {
              setQ("");
              setGroup("catalog");
            }}
          >
            {tr("seeCatalog")}
          </Button>
        </div>
      )}
    </DialogContent>
  );
}
