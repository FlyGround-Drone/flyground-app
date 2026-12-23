import { useCallback, useState } from "react";
import { deleteProject, listProjects, type Draft } from "@/modules/studio/drafts";
import { Button } from "@flyground/editor/components/ui/button";
import { catalog } from "@/modules/catalog/state";
import { useTranslations } from "next-intl";
import { HardDrive, ArrowUpRight, Trash2 } from "lucide-react";
import Link from "next/link";
import Image from "next/image";
export const unavailableMaps =
  "Local map storage is unavailable. Check browser permissions or use the arena.";
export function usePlaces(setError: (message: string) => void) {
  const tr = useTranslations();
  const [projects, setProjects] = useState<Draft[]>([]);
  const load = useCallback(async () => setProjects(await listProjects()), []);
  return {
    load,
    cards: (
      <>
        {catalog.maps.map((place) => (
          <article key={place.id} className="map-card">
            <div className="map-card-art">
              <Image fill unoptimized src={place.cover} alt="" />
            </div>
            <div className="map-card-body">
              <span className="eyebrow">48 × 32 m</span>
              <h2>{place.name}</h2>
              <div className="map-card-actions">
                <Button asChild variant="secondary">
                  <Link href="/fly">
                    {tr("flyHere")} <ArrowUpRight size={16} />
                  </Link>
                </Button>
              </div>
            </div>
          </article>
        ))}
        {projects.map(({ id, manifest }) => (
          <article className="map-card" key={id}>
            <div className="map-card-art local-art">
              <HardDrive size={62} strokeWidth={1} />
            </div>
            <div className="map-card-body">
              <span className="eyebrow">{tr("onlyOnThisBrowser")}</span>
              <h2>{manifest.name}</h2>
              <div className="map-card-actions">
                <Button asChild variant="secondary">
                  <Link href={"/fly?map=" + encodeURIComponent(id)}>
                    {tr("flyHere")} <ArrowUpRight size={16} />
                  </Link>
                </Button>
                <Button asChild variant="ghost">
                  <Link href={"/create?id=" + encodeURIComponent(id)}>{tr("studio_edit")}</Link>
                </Button>
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={tr("removeMap", { name: manifest.name })}
                  onClick={async () => {
                    if (!confirm(tr("removeMap", { name: manifest.name }) + "?")) return;
                    try {
                      await deleteProject(id);
                      setProjects((items) => items.filter((row) => row.id !== id));
                    } catch {
                      setError(tr("studio_failed"));
                    }
                  }}
                >
                  <Trash2 size={16} />
                </Button>
              </div>
            </div>
          </article>
        ))}
      </>
    ),
    share: (_id: string) => null,
    section: null,
    footer: <a href="/open-source-notices.txt">{tr("flyground")}</a>,
  };
}
