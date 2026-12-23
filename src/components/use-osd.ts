"use client";
import { useState, useEffect } from "react";
import { useOsdOwner } from "@/platform/osd";
import { loadOsd, saveOsd, type SavedOsd } from "@/modules/osd/storage";
import { defaults, type OsdSettings } from "../modules/osd/profiles";

export function useOsd(running = false) {
  const owner = useOsdOwner();
  const [library, setLibrary] = useState<SavedOsd>();
  const [saving, setSaving] = useState(false);
  const current = library?.owner === owner ? library : undefined;
  useEffect(() => {
    if (running || current) return;
    const controller = new AbortController();
    void loadOsd(owner, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setLibrary({ ...result, owner });
      })
      .catch(() => {
        if (!controller.signal.aborted) setLibrary({ owner, revision: 0, settings: defaults, offline: true });
      });
    return () => controller.abort();
  }, [owner, current, running]);
  return {
    settings: current?.settings ?? defaults,
    canEdit: !!owner,
    loaded: !!current,
    offline: current?.offline,
    saving,
    refresh: () => setLibrary(undefined),
    async save(settings: OsdSettings) {
      if (running || saving || !current) throw Error("Unavailable");
      setSaving(true);
      try {
        setLibrary(await saveOsd(current, settings));
      } finally {
        setSaving(false);
      }
    },
  };
}
export type OsdStore = ReturnType<typeof useOsd>;
