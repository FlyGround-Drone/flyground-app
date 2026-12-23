"use client";
import { useMessages } from "next-intl";
import english from "@/i18n/en";

// The simulator, local files and API use stable English labels and enum values.
// Translate those at the display boundary. User content never goes through this lookup.
// Preserve the legacy lookup order for duplicate English strings across catalogs.
function priority(key: string) {
  if (key === "modelScale" || key === "osdSaving") return 2;
  return key.startsWith("studio_") ? 1 : 0;
}
const labels = new Map(
  Object.entries(english)
    .sort(([a], [b]) => priority(a) - priority(b))
    .filter(([, text]) => !text.includes("{"))
    .map(([key, text]) => [text, key as keyof typeof english]),
);

export function useLabel() {
  const messages = useMessages();
  return (value?: string | null) => {
    const progress = value?.match(/^Preparing scenery · (\d{1,3}%)$/);
    if (progress) return messages.preparingScenery2.trimEnd() + " " + progress[1];
    const key = value && labels.get(value);
    return key ? messages[key] : (value ?? "");
  };
}

// An imported map may have its own free-form notes. Only translate the app's default warning.
export function useCoverageLabel() {
  const messages = useMessages();
  const key = "manuallyAlignedLocalScanCheckCollisionCoverage";
  return (value?: string) => (value === english[key] ? messages[key] : value);
}
