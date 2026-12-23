import { frames, motors, propellers, propellerPreset } from "./parts";
import type { DroneBuild } from "./schema";
import { catalog } from "@/modules/catalog/state";
import { seriesEntry } from "./series";

export const families = ["FPV", "Camera"] as const;
const fpvUses = ["Freestyle", "Racing", "Micro", "Cinewhoop", "Long range", "Immersive"] as const;
const normalize = (value: string) =>
  value
    .toLowerCase()
    .replace(/(\d)\s*(?:"|″|”|inches\b|inch\b|in\b)/g, "$1inch")
    .replace(/(\d)\s+(mm|g|mah|kv|s)\b/g, "$1$2")
    .replace(/(\d)[.,](?=\d)/g, "$1.")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z0-9+.]+/g, " ")
    .trim();
const compact = (value: string) => normalize(value).replaceAll(" ", "");
export function describeAircraft(build: DroneBuild) {
  const p = build.profile,
    parts = p.parts,
    model = parts?.model,
    entry = seriesEntry(model);
  const frame = model ? frames[model] : undefined;
  const preset = parts && propellerPreset(parts);
  const propeller = preset && (entry ? entry.propeller : propellers[preset].label);
  const listing =
    catalog.drones.find((d) => d.id === build.id) ??
    (model ? catalog.drones.find((d) => d.build.profile.parts?.model === model) : undefined);
  const { use, aliases } = listing ?? { use: "Custom", aliases: "" };
  const family = use === "Custom" || fpvUses.some((v) => v === use) ? families[0] : families[1];
  const brand = listing?.brand ?? frame?.make ?? "Custom",
    mine = build.id.startsWith("local-");
  const grams = Number((p.massKg * 1000).toFixed(2));
  const weight =
    grams < 100
      ? "Under 100 g"
      : grams < 250
        ? "100–249 g"
        : grams < 500
          ? "250–499 g"
          : grams < 1000
            ? "500–999 g"
            : "1 kg and up";
  const level =
    build.assistance === "position"
      ? ["Cinema", "Photography", "Immersive"].includes(use)
        ? "Intermediate"
        : "Beginner"
      : ["Racing", "Freestyle", "Long range"].includes(use)
        ? "Advanced"
        : "Intermediate";
  const diameter = parts?.diameter ?? (p.visual?.propRadiusM ?? 0) * 2000;
  const props = !diameter
    ? "Unknown"
    : diameter < 51
      ? "Up to 2″"
      : diameter < 102
        ? "Over 2″ to 4″"
        : diameter < 153
          ? "Over 4″ to 6″"
          : "Over 6″";
  const cells = p.battery.cells + "S";
  const assist =
    build.assistance === "position"
      ? "Position hold"
      : build.assistance === "altitude"
        ? "Altitude hold"
        : build.mode === "acro"
          ? "Acro"
          : "Self-leveling";
  const title = compact(brand + " " + p.name);
  const searchable = [
    brand,
    p.name,
    frame?.name,
    propeller,
    parts && motors[parts.motor].name,
    aliases,
    use,
    family,
    level,
    assist,
    build.mode,
    cells,
    p.battery.capacityMah + " mAh",
    grams + " g",
    diameter + " mm",
    Number((diameter / 25.4).toFixed(1)) + " inch",
    grams < 250 ? "sub250 under250" : "",
    entry?.speeds.map((x) => x.name).join(" "),
    build.assistance !== "off" ? "stabilized stabilised stabilise hold" : "manual",
    family === "Camera" ? "leisure consumer grand public photo" : "",
    entry?.manual ? "manual acro" : "",
    entry?.lens.axes ? "gimbal nacelle" : "",
    parts && parts.kv + " kv",
  ]
    .filter(Boolean)
    .map((v) => normalize(String(v)));
  const rank = listing?.rank ?? 1000;
  return {
    build,
    model,
    mine,
    brand,
    entry,
    propeller,
    use,
    family,
    grams,
    weight,
    level,
    props,
    cells,
    assist,
    title,
    aliases: normalize(aliases ?? "").split(" "),
    index: [title, ...searchable.map(compact), ...searchable].join(" "),
    words: new Set(searchable.flatMap((v) => v.split(" "))),
    rank: mine ? -1 : rank,
  };
}
export type Aircraft = ReturnType<typeof describeAircraft>;
// Match measurements as whole tokens so 5 inches does not match 2.5 inches.
function matchesSearch(a: Aircraft, tokens: string[]) {
  return tokens.every((part) =>
    /^\d+(?:\.\d+)?(?:mm|inch|g|mah|kv|s)$/.test(part) ? a.words.has(part) : a.index.includes(part),
  );
}
export const facets = {
  brand: "Brand",
  use: "Use",
  level: "Experience",
  assist: "Flight assistance",
  weight: "Weight",
  cells: "Battery",
  props: "Propeller size",
} as const;
export type Facet = keyof typeof facets;
export const facetKeys = Object.keys(facets) as Facet[];
export const groups = ["All", "FPV", "Camera", "Favorites", "My aircraft"] as const;
export const sorts = ["Relevance", "Name A–Z", "Lightest first", "Heaviest first"] as const;
export type Filters = Partial<Record<Facet, string>> & {
  q?: string;
  group?: (typeof groups)[number];
  sort?: (typeof sorts)[number];
};
export function findAircraft(items: Aircraft[], filters: Filters, favorites: readonly string[]) {
  const { q = "", group = "All", sort } = filters;
  const term = compact(q),
    tokens = normalize(q).split(" ");
  const score = (a: Aircraft) =>
    term && a.title === term
      ? -4
      : term && a.aliases.includes(term)
        ? -3
        : term && a.title.includes(term)
          ? -2
          : a.rank;
  return items
    .filter(
      (a) =>
        (group === "All" ||
          group === a.family ||
          (group === "My aircraft" && a.mine) ||
          (group === "Favorites" && favorites.includes(a.build.id))) &&
        facetKeys.every((key) => !filters[key] || filters[key] === a[key]) &&
        matchesSearch(a, tokens),
    )
    .sort((a, b) =>
      sort === "Name A–Z"
        ? a.build.profile.name.localeCompare(b.build.profile.name, "en", { numeric: true })
        : sort === "Lightest first"
          ? a.grams - b.grams
          : sort === "Heaviest first"
            ? b.grams - a.grams
            : score(a) - score(b),
    );
}
export function readFilters(search: string): Filters {
  const params = new URLSearchParams(search);
  const f: Filters = {
    group: groups.find((g) => g === params.get("group")),
    sort: sorts.find((s) => s === params.get("sort")),
    q: params.get("q")?.slice(0, 100),
  };
  for (const key of facetKeys) f[key] = params.get(key)?.slice(0, 80);
  return f;
}
export function filterQuery(filters: Filters) {
  const params = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value && !(key === "group" && value === "All") && !(key === "sort" && value === "Relevance"))
      params.set(key, value);
  }
  return params.toString();
}
