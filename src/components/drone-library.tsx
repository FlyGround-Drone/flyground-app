"use client";
import { track } from "@/platform/events";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowDownUp,
  RectangleGoggles,
  Warehouse,
  LayoutGrid,
  Box,
  Camera,
  ChevronDown,
  Glasses,
  Heart,
  Layers3,
  ListFilter,
  Plus,
  Search,
  Upload,
  UserRound,
  X,
} from "lucide-react";
import { SiteHeader } from "./site-header";
import { Button } from "@flyground/editor/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@flyground/editor/components/ui/dialog";
import { AircraftDetail, AircraftImage, AircraftLinks, ManageAircraft } from "./aircraft-detail";
import { AircraftComparison } from "./aircraft-comparison";
import { DRONES } from "../modules/drones/catalog";
import {
  describeAircraft,
  facetKeys,
  facets,
  filterQuery,
  findAircraft,
  groups,
  readFilters,
  sorts,
  type Aircraft,
  type Facet,
  type Filters,
} from "../modules/drones/discovery";
import {
  builtinBuild,
  available,
  saveDraft,
  importedCopy,
  removeBuild,
  listFavorites,
  saveFavorites,
} from "@/modules/drones/storage";
import { HangarBench } from "./hangar-bench";
import { useFleet } from "@/platform/fleet";
import { PageSkeleton } from "./page-skeleton";

const icons = [Layers3, Glasses, Camera, Heart, UserRound];
function LibraryFilters({
  items,
  filters,
  change,
  count,
  favorites,
}: {
  items: Aircraft[];
  filters: Filters;
  change: (f: Filters) => void;
  count: number;
  favorites: string[];
}) {
  const localize = useLabel();
  const tr = useTranslations();
  const [expanded, setExpanded] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const [outside, setOutside] = useState(false);
  const focusSearch = useCallback(() => {
    input.current?.scrollIntoView({ block: "center" });
    input.current?.focus({ preventScroll: true });
    input.current?.select();
  }, []);
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.key !== "/" ||
        event.metaKey ||
        event.ctrlKey ||
        event.altKey ||
        event.defaultPrevented ||
        document.querySelector('[role="dialog"]')
      )
        return;
      if (
        event.target instanceof Element &&
        event.target.closest("input,textarea,select,[contenteditable=true]")
      )
        return;
      event.preventDefault();
      focusSearch();
    };
    const observer = new IntersectionObserver(([entry]) => setOutside(entry.boundingClientRect.bottom < 0));
    if (input.current) observer.observe(input.current);
    window.addEventListener("keydown", shortcut);
    return () => {
      observer.disconnect();
      window.removeEventListener("keydown", shortcut);
    };
  }, [focusSearch]);
  const active = facetKeys.filter((k) => filters[k]);
  const group = filters.group ?? "All";
  const official = items.filter((a) => !a.mine);
  const personal = items.filter((a) => a.mine);
  const counts = [
    official.length,
    official.filter((a) => a.family === "FPV").length,
    official.filter((a) => a.family === "Camera").length,
    official.filter((a) => favorites.includes(a.build.id)).length,
    personal.length,
  ];
  function selector(key: Facet) {
    const groupItems = group === "My aircraft" ? personal : official;
    const choices = Array.from(new Set(groupItems.map((item) => item[key]))).sort((a, b) =>
      a.localeCompare(b, "en", { numeric: true }),
    );
    return (
      <label className="fleet-select" key={key}>
        <select
          aria-label={localize(facets[key])}
          value={filters[key] ?? ""}
          onChange={(e) => change({ ...filters, [key]: e.target.value })}
        >
          <option value="">{key === "brand" ? tr("allBrands") : localize(facets[key])}</option>
          {choices.map((v) => (
            <option value={v} key={v}>
              {localize(v)}
            </option>
          ))}
        </select>
        <ChevronDown size={16} />
      </label>
    );
  }
  return (
    <>
      {outside && (
        <button className="fleet-return" onClick={focusSearch} aria-label={tr("backToAircraftSearch")}>
          <Search size={19} />
        </button>
      )}
      <div className="fleet-search">
        <label className="fleet-input">
          <Search size={20} aria-hidden />
          <input
            type="search"
            ref={input}
            aria-keyshortcuts="/"
            aria-label={tr("searchAircraft")}
            placeholder={tr("searchByModelBrandOrUse")}
            maxLength={100}
            value={filters.q ?? ""}
            onChange={(e) => change({ ...filters, q: e.target.value })}
          />
          <kbd aria-hidden="true">/</kbd>
        </label>
        {selector("brand")}
        <Button
          variant="outline"
          aria-expanded={expanded}
          aria-controls="aircraft-filters"
          onClick={() => setExpanded(!expanded)}
        >
          <ListFilter />
          {tr("filters")}
          {active.length > 0 && " (" + active.length + ")"}
        </Button>
      </div>
      <div id="aircraft-filters" hidden={!expanded}>
        {expanded && facetKeys.slice(1).map(selector)}
      </div>
      {active.length > 0 && (
        <div className="fleet-applied">
          {active.map((k) => (
            <button
              key={k}
              aria-label={tr("removeFilter", { facet: localize(facets[k]) })}
              onClick={() => change({ ...filters, [k]: undefined })}
            >
              {localize(filters[k])} <X size={14} />
            </button>
          ))}
          <button onClick={() => change({ group, q: filters.q, sort: filters.sort })}>
            {tr("clearFilters")}
          </button>
        </div>
      )}
      <div className="fleet-toolbar">
        <div role="group" aria-label={tr("collections")} className="fleet-groups">
          {groups.map((label, i) => {
            const Icon = icons[i];
            return (
              <button
                key={label}
                aria-pressed={group === label}
                onClick={() => change({ ...filters, group: label })}
              >
                <Icon size={16} aria-hidden />
                {localize(label)}
                <small>{counts[i]}</small>
              </button>
            );
          })}
        </div>
        <div className="fleet-sort">
          <span aria-live="polite" aria-atomic="true">
            {count} {count === 1 ? tr("result") : tr("results")}
          </span>
          <label className="fleet-select">
            <ArrowDownUp size={15} />
            <select
              aria-label={tr("sortAircraft")}
              value={filters.sort ?? sorts[0]}
              onChange={(e) => change({ ...filters, sort: e.target.value as Filters["sort"] })}
            >
              {sorts.map((sort) => (
                <option value={sort} key={sort}>
                  {localize(sort)}
                </option>
              ))}
            </select>
            <ChevronDown size={14} />
          </label>
        </div>
      </div>
    </>
  );
}

export default function DroneLibrary() {
  const [stock] = useState(() => DRONES.map((p) => describeAircraft(builtinBuild(p.id))));
  const brands = new Set(stock.map((item) => item.brand)).size;
  const localize = useLabel();
  const tr = useTranslations();
  const extension = useFleet();
  const { fleet, setFleet, resume, refresh } = extension;
  const [activeId, setActiveId] = useState("");
  const saved = useMemo(() => (fleet ? available(fleet) : []), [fleet]);
  const active = saved.find((b) => b.id === activeId) ?? saved[0];
  const bench = useRef<HTMLElement>(null);
  const [comparison, setComparison] = useState<string[]>([]),
    [favorites, setFavorites] = useState<string[]>([]);
  const [filters, setFilters] = useState<Filters>({});
  const [details, setDetails] = useState<Aircraft | null>(null);
  const [message, setMessage] = useState(""),
    [remove, setRemove] = useState<string | null>(null),
    [busy, setBusy] = useState(false);
  const [importing, setImporting] = useState(false);
  const opener = useRef<HTMLButtonElement | null>(null);
  useEffect(() => {
    let active = true;
    const restore = () => setFilters(readFilters(location.search));
    const sync = () => {
      void refresh().catch(() => {
        if (active) {
          setFleet({ owner: null, rows: [] });
          setMessage("Saved aircraft data is invalid.");
        }
      });
    };
    window.addEventListener("popstate", restore);
    window.addEventListener("online", sync);
    window.addEventListener("focus", sync);
    queueMicrotask(() => {
      if (active) {
        restore();
        setActiveId(new URLSearchParams(location.search).get("selected") ?? "");
        sync();
      }
    });
    void listFavorites()
      .then((ids) => {
        if (active) setFavorites(ids);
      })
      .catch(() => {
        if (active) setMessage("Local favorites are unavailable. You can still browse all aircraft.");
      });
    return () => {
      active = false;
      window.removeEventListener("popstate", restore);
      window.removeEventListener("online", sync);
      window.removeEventListener("focus", sync);
    };
  }, [refresh, setFleet]);
  function change(f: Filters) {
    setFilters(f);
    const query = filterQuery(f);
    window.history.replaceState(null, "", location.pathname + (query ? "?" + query : ""));
  }
  function remember(ids: string[]) {
    setFavorites(ids);
    void saveFavorites(ids).catch(() =>
      setMessage("Favorites are only available until you leave this page."),
    );
  }
  async function act(task: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await task();
    } catch (e) {
      setMessage((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function add(source: unknown) {
    if (!fleet) return;
    const { build, legacy } = importedCopy(source);
    const next = await saveDraft({ build, legacy, owner: fleet.owner, expected: null }, false);
    if (!extension.accept(next)) return;
    setActiveId(build.id);
    change({});
    bench.current?.focus();
    bench.current?.scrollIntoView({ block: "start" });
  }
  const items = useMemo(() => [...saved.map(describeAircraft), ...stock], [saved, stock]);
  const shelf = filters.group === "My aircraft" ? items.filter((item) => item.mine) : stock;
  const visible = findAircraft(shelf, filters, favorites);
  const selected = comparison.flatMap((id) =>
    items.filter((item) => item.build.id === id).map((a) => a.build),
  );
  return (
    <div className="home-shell">
      <SiteHeader />
      <main id="main" className="fleet">
        <div className="fleet-heading">
          <div>
            <h1>
              {tr("aircraftHangar")}
              <span className="orange-dot">.</span>
            </h1>
          </div>
          <div>
            <Button asChild variant="outline">
              <Link href="/controls#goggles">
                <RectangleGoggles />
                {tr("osdTitle")}
              </Link>
            </Button>
            <Button
              variant="ghost"
              aria-expanded={importing}
              disabled={busy || !fleet}
              onClick={() => setImporting(!importing)}
            >
              <Upload />
              {tr("importAnAircraft")}
            </Button>
            {active && (
              <Button asChild>
                <Link prefetch={false} href="/drones/edit">
                  <Plus />
                  {tr("fromScratch")}
                </Link>
              </Button>
            )}
          </div>
        </div>
        {importing && (
          <label className="field fleet-import">
            {tr("aircraftFileJson")}
            <input
              type="file"
              accept=".json"
              disabled={busy || !fleet}
              onChange={async (e) => {
                const element = e.currentTarget,
                  file = element.files?.[0];
                if (!file) return;
                setBusy(true);
                setMessage("");
                try {
                  if (file.size > 64000) throw new Error("Aircraft JSON files are limited to 64 KB.");
                  await add(JSON.parse(await file.text()));
                } catch (error) {
                  setMessage(error instanceof Error ? error.message : String(error));
                } finally {
                  setBusy(false);
                  element.value = "";
                }
              }}
            />
          </label>
        )}
        {message && (
          <p role="status" className="form-message">
            {localize(message)}
          </p>
        )}
        {extension.dialog}
        {resume && (
          <div className="sync-callout">
            <span>{tr("unsavedDraft")}</span>
            <Link href={"/drones/edit?resume=" + resume}>{tr("resumeDraft")}</Link>
          </div>
        )}
        {extension.notices(busy, act)}
        <section className="personal-hangar" ref={bench} tabIndex={-1} aria-label={tr("myAircraft")}>
          {!fleet ? (
            <PageSkeleton kind="workshop" title={tr("loadingAircraft")} />
          ) : active ? (
            <>
              <div className="bench-heading">
                <h2>
                  <Warehouse />
                  {tr("myAircraft")} <span>{saved.length}</span>
                </h2>
                <a href="#catalog" onClick={() => change({})}>
                  <Plus />
                  {tr("addCatalog")}
                </a>
              </div>
              {!details && (
                <HangarBench items={saved} selected={active} change={(b) => setActiveId(b.id)}>
                  {active.needsReview && <p>{tr("reviewFlightSettingsInTheWorkshopBefore")}</p>}
                  <AircraftLinks item={describeAircraft(active)} full />
                  {extension.actions(active)}
                  <ManageAircraft item={describeAircraft(active)} remove={() => setRemove(active.id)} />
                </HangarBench>
              )}
            </>
          ) : (
            <div className="empty-bench">
              <div>
                <span>
                  <Warehouse size={18} />
                  {tr("myAircraft")}
                </span>
                <h2>{tr("firstDrone")}</h2>
                <p>{tr("emptyHangar", { count: stock.length })}</p>
                <div>
                  <Button asChild>
                    <a href="#catalog" onClick={() => change({})}>
                      <LayoutGrid />
                      {tr("addCatalog")}
                    </a>
                  </Button>
                  <Button asChild variant="outline">
                    <Link href="/drones/edit" prefetch={false}>
                      <Plus />
                      {tr("fromScratch")}
                    </Link>
                  </Button>
                </div>
              </div>
              <div className="blueprint" aria-hidden="true">
                {stock[0] && <AircraftImage item={stock[0]} />}
              </div>
            </div>
          )}
        </section>
        <section id="catalog" tabIndex={-1}>
          <h2>
            {tr("catalog")}
            <span className="orange-dot">.</span>
          </h2>
          <p>
            {stock.length} {tr("modelsFrom")} {brands} {tr("brandsFlightBehaviorIsEstimated")}
          </p>
          <LibraryFilters
            items={items}
            filters={filters}
            count={visible.length}
            change={change}
            favorites={favorites}
          />
          {!visible.length && (
            <div className="fleet-empty">
              <Search size={28} />
              <h2>
                {filters.group === "Favorites" && !favorites.length
                  ? tr("noFavoritesYet")
                  : filters.group === "My aircraft" && !saved.length
                    ? tr("noSavedAircraftYet")
                    : tr("noMatchingAircraft")}
              </h2>
              <p>
                {filters.group === "Favorites" && !favorites.length
                  ? tr("useTheHeartOnAnAircraftTo")
                  : filters.group === "My aircraft" && !saved.length
                    ? tr("aircraftCatalogHint")
                    : tr("tryADifferentSearchOrClearYour")}
              </p>
              <Button variant="secondary" onClick={() => change({})}>
                {tr("showAllAircraft")}
              </Button>
            </div>
          )}
          <div className="fleet-grid">
            {visible.map((item) => {
              const { build, brand, use, grams, cells, mine, family } = item;
              const { id, profile: p } = build;
              const favorite = favorites.includes(id),
                comparing = comparison.includes(id);
              const inspect = (e: React.MouseEvent<HTMLButtonElement>) => {
                opener.current = e.currentTarget;
                track({ event: "feature_used", feature: "aircraft_inspected" });
                setDetails(item);
              };
              return (
                <article key={id} className="fleet-card" data-family={family} data-use={use}>
                  <div className="fleet-studio">
                    <button
                      className="fleet-art"
                      onClick={inspect}
                      aria-label={tr("viewAircraft", { name: brand + " " + p.name })}
                    >
                      <AircraftImage item={item} />
                      <span>
                        <Box size={15} />
                        {tr("text3d")}
                      </span>
                    </button>
                    <span className="fleet-tag">{localize(use)}</span>
                    <button
                      aria-pressed={favorite}
                      aria-label={tr("favoriteAircraft", { name: p.name })}
                      className="fleet-favorite"
                      onClick={() =>
                        remember(favorite ? favorites.filter((k) => k !== id) : [...favorites, id])
                      }
                    >
                      <Heart size={18} fill={favorite ? "currentColor" : "none"} />
                    </button>
                  </div>
                  <div className="fleet-info">
                    <span>{brand}</span>
                    <h2>
                      <button onClick={inspect}>{p.name}</button>
                    </h2>
                    <p>
                      {grams} {tr("gAllUp2")} {cells} · {p.battery.capacityMah} mAh
                    </p>
                    {mine ? (
                      <ManageAircraft item={item} remove={() => setRemove(id)} />
                    ) : (
                      <button
                        className="add-aircraft"
                        disabled={busy || !fleet}
                        onClick={() => act(() => add(build))}
                      >
                        <Plus size={16} />
                        {tr("addHangar")}
                      </button>
                    )}
                    {build.needsReview && (
                      <p className="field-hint">{tr("reviewFlightSettingsInTheWorkshopBefore")}</p>
                    )}
                  </div>
                  <div className="fleet-actions">
                    <label>
                      <input
                        type="checkbox"
                        aria-label={tr("compareAircraftName", { name: p.name })}
                        checked={comparing}
                        disabled={!comparing && comparison.length >= 2}
                        onChange={(e) =>
                          setComparison(
                            e.target.checked ? [...comparison, id] : comparison.filter((k) => k !== id),
                          )
                        }
                      />
                      {tr("compare")}
                    </label>
                    <AircraftLinks item={item} />
                  </div>
                </article>
              );
            })}
          </div>
        </section>
        {!!selected.length && (
          <aside className="fleet-tray" aria-label={tr("aircraftToCompare")}>
            {selected.map((b) => (
              <button
                key={b.id}
                aria-label={tr("stopComparingAircraft", { name: b.profile.name })}
                onClick={() => setComparison(comparison.filter((k) => k !== b.id))}
              >
                <span>{b.profile.name}</span>
                <X size={16} />
              </button>
            ))}
            {selected.length === 2 ? (
              <button
                onClick={() => {
                  const target = document.getElementById("comparison");
                  target?.focus();
                  target?.scrollIntoView();
                }}
              >
                {tr("compare2")}
              </button>
            ) : (
              <span>{tr("chooseOneMore")}</span>
            )}
          </aside>
        )}
        {selected.length === 2 && <AircraftComparison selected={selected} />}
        <Dialog
          open={details !== null}
          onOpenChange={(open) => {
            if (!open) {
              setDetails(null);
            }
          }}
        >
          {details && (
            <AircraftDetail
              item={details}
              restoreFocus={() => opener.current?.focus({ preventScroll: true })}
            />
          )}
        </Dialog>
        <Dialog
          open={remove !== null}
          onOpenChange={(open) => {
            if (!open) setRemove(null);
          }}
        >
          <DialogContent>
            <DialogHeader>
              <DialogTitle>{tr("removeThisAircraft")}</DialogTitle>
              <DialogDescription>{tr("removeAircraftMessage")}</DialogDescription>
            </DialogHeader>
            <Button
              variant="destructive"
              disabled={busy}
              onClick={async () => {
                if (!remove) return;
                setBusy(true);
                try {
                  const row = fleet?.rows.find((r) => r.build.id === remove);
                  if (!row || !fleet?.owner) return;
                  setFleet(await removeBuild(remove, fleet.owner, row.tag));
                  setComparison((ids) => ids.filter((id) => id !== remove));
                  remember(favorites.filter((id) => id !== remove));
                  setRemove(null);
                } catch (e) {
                  setMessage(String(e));
                } finally {
                  setBusy(false);
                }
              }}
            >
              {tr("remove")}
            </Button>
          </DialogContent>
        </Dialog>
      </main>
    </div>
  );
}
