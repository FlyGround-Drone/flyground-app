"use client";
import { PageSkeleton } from "./page-skeleton";
import { useLabel, useCoverageLabel } from "@/i18n/labels";
import { useLocale } from "next-intl";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useEffect, useState } from "react";
import { ArrowUpRight, HardDrive, Plus, Trash2 } from "lucide-react";
import { SiteHeader } from "./site-header";
import { Button } from "./ui/button";
import { listLocalMaps, removeLocalMap, saveLocalMap, type LocalMap } from "@/modules/maps/storage";
import { catalog } from "@/modules/catalog/state";

import { deleteProject, listProjects, type Draft } from "@/modules/studio/drafts";
import Image from "next/image";
export default function MapLibrary() {
  const [projects, setProjects] = useState<Draft[]>([]);
  const coverageLabel = useCoverageLabel();
  const localize = useLabel();
  const locale = useLocale();
  const tr = useTranslations();
  const [maps, setMaps] = useState<LocalMap[]>([]),
    [error, setError] = useState(""),
    [loading, setLoading] = useState(true);
  const [removed, setRemoved] = useState<LocalMap | null>(null);
  useEffect(() => {
    let disposed = false;
    Promise.all([listLocalMaps(), listProjects()])
      .then(([rows, saved]) => {
        if (!disposed) setProjects(saved);
        if (!disposed) setMaps(rows);
      })
      .catch(() => {
        if (!disposed)
          setError(
            "Your browser could not open local map storage. Check storage permissions or choose a public map.",
          );
      })
      .finally(() => {
        if (!disposed) setLoading(false);
      });
    return () => {
      disposed = true;
    };
  }, []);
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
          {catalog.maps.map((place) => (
            <article key={place.id} className="map-card">
              <div className="map-card-art"><Image fill unoptimized src={place.cover} alt="" /></div>
              <div className="map-card-body">
                <span className="eyebrow">48 × 32 m</span><h2>{place.name}</h2>
                <div className="map-card-actions"><Button asChild variant="secondary">
                  <Link href="/fly">{tr("flyHere")} <ArrowUpRight size={16} /></Link>
                </Button></div>
              </div>
            </article>
          ))}
          {projects.map(({ id, manifest }) => (
            <article className="map-card" key={id}>
              <div className="map-card-art local-art"><HardDrive size={62} strokeWidth={1} /></div>
              <div className="map-card-body">
                <span className="eyebrow">{tr("onlyOnThisBrowser")}</span><h2>{manifest.name}</h2>
                <div className="map-card-actions">
                  <Button asChild variant="secondary"><Link href={"/fly?map=" + encodeURIComponent(id)}>{tr("flyHere")} <ArrowUpRight size={16} /></Link></Button>
                  <Button asChild variant="ghost"><Link href={"/create?id=" + encodeURIComponent(id)}>{tr("studio_edit")}</Link></Button>
                  <Button variant="ghost" size="icon" aria-label={tr("removeMap", {name: manifest.name})} onClick={async () => {
                    if (!confirm(tr("removeMap", {name: manifest.name}) + "?")) return;
                    try { await deleteProject(id); setProjects(items => items.filter(row => row.id !== id)); }
                    catch { setError(tr("studio_failed")); }
                  }}><Trash2 size={16} /></Button>
                </div>
              </div>
            </article>
          ))}
        </div>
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
                    <Link href={`/fly?map=${encodeURIComponent(row.id)}`}>
                      {tr("flyHere")} <ArrowUpRight size={16} />
                    </Link>
                  </Button>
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
        <a href="/open-source-notices.txt">{tr("flyground")}</a>
      </footer>
    </div>
  );
}
