"use client";
import { PageSkeleton } from "./page-skeleton";
import { track } from "@/platform/events";
import { useLabel, useCoverageLabel } from "../i18n/labels";
import { useLocale } from "next-intl";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, HardDrive, Plus, Trash2 } from "lucide-react";
import { usePlaces, unavailableMaps } from "@/platform/places";
import { SiteHeader } from "./site-header";
import { Button } from "@flyground/editor/components/ui/button";
import { listLocalMaps, removeLocalMap, saveLocalMap, type LocalMap } from "../modules/maps/storage";


export default function MapLibrary() {

  const coverageLabel = useCoverageLabel();
  const localize = useLabel();
  const locale = useLocale();
  const tr = useTranslations();
  const [maps, setMaps] = useState<LocalMap[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const places = usePlaces(setError);
  const { load } = places;
  const [removed, setRemoved] = useState<LocalMap | null>(null);
  useEffect(() => {
    let disposed = false;
    Promise.all([listLocalMaps(), load()])
      .then(([rows]) => {
        if (!disposed) setMaps(rows);
      })
      .catch(() => {
        if (!disposed)
          setError(
            unavailableMaps,
          );
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, [load]);
  async function remove(id: string) {
    try {
      await removeLocalMap(id);
      setRemoved(maps.find((r) => r.id === id) ?? null);
      setMaps((rows) => rows.filter((r) => r.id !== id));
    } catch {
      setError("This map could not be removed. Try again after checking browser storage permissions.");
    }
  }
  async function undo() {
    if (!removed) return;
    try {
      await saveLocalMap(removed);
      setMaps((rows) => [...rows.filter((r) => r.id !== removed.id), removed]);
      setRemoved(null);
    } catch {
      setError("There is not enough browser storage to restore this map. Remove another map and retry.");
    }
  }
  return (
    <div className="home-shell">
      <SiteHeader />
      <main id="main" className="library-main">
        <div className="library-heading">
          <div>
            <h1>{tr("yourMaps")}</h1>
            <p>{tr("chooseALocationOrBringAPlace")}</p>
          </div>
          <Button asChild>
            <Link href="/create">
              <Plus size={17} />
              {tr("studio_new")}
            </Link>
          </Button>
        </div>

        {error && (
          <p role="alert" className="form-error">
            {localize(error)}
          </p>
        )}
        {removed && (
          <div className="local-banner" role="status">
            <p>
              {tr("removed")} {removed.manifest.name} {tr("fromThisBrowser")}
            </p>
            <Button variant="ghost" onClick={() => void undo()}>
              {tr("undoRemoval")}
            </Button>
          </div>
        )}
        <div className="map-grid places">
          {places.cards}
        </div>
        {places.section}
        {maps.length>0 && <h2 className="local-places">{tr("onlyOnThisBrowser")}</h2>}
        <div className="map-grid places">
          {maps.map((row) => (
            <article className="map-card" key={row.id}>
              <div className="map-card-art local-art">
                <HardDrive size={62} strokeWidth={1} />
                <span>
                  {tr("local")} {new Date(row.savedAt).toLocaleDateString(locale)}
                </span>
              </div>
              <div className="map-card-body">
                <span className="eyebrow">{tr("onlyOnThisBrowser")}</span>
                <h2>{row.manifest.name}</h2>
                <p>{coverageLabel(row.manifest.coverage)}</p>
                <div className="map-meta">
                  <span>{(row.scan.size / 1e6).toFixed(1)} MB</span>
                  <span>
                    {row.manifest.author || tr("you")} · {row.manifest.license}
                  </span>
                </div>
                <div className="map-card-actions">
                  <Button asChild variant="secondary">
                    <Link onClick={() => track({ event: "feature_used", feature: "map_selected" })} href={`/fly?map=${encodeURIComponent(row.id)}`}>
                      {tr("flyHere")} <ArrowUpRight size={16} />
                    </Link>
                  </Button>
                  {places.share(row.id)}
                  <Button asChild variant="ghost">
                    <Link href={`/create?align=1&id=${encodeURIComponent(row.id)}`}>{tr("edit")}</Link>
                  </Button>
                  <Button asChild variant="ghost">
                    <Link href={`/create?id=${encodeURIComponent(row.id)}`}>{tr("studio_edit")}</Link>
                  </Button>
                  <Button
                    variant="ghost"
                    size="icon"
                    aria-label={tr("removeMap", { name: row.manifest.name })}
                    onClick={() => void remove(row.id)}
                  >
                    <Trash2 size={16} />
                  </Button>
                </div>
              </div>
            </article>
          ))}
        </div>
        {loading && <PageSkeleton title={tr("openingYourLocalLibrary")}/>}
      </main>
      <footer className="site-footer">
        <span>{tr("importedPlacesStayOnThisDevice")}</span>
        {places.footer}
      </footer>
    </div>
  );
}
