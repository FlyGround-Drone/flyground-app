"use client";
import { track } from "@/platform/events";
import { useLabel } from "../../i18n/labels";
import { useTranslations } from "next-intl";
import { useEffect, useState } from "react";
import { SiteHeader } from "../../components/site-header";
import { Button } from "@flyground/editor/components/ui/button";
import { ControlSettings } from "../../components/control-settings";
import { OsdButton } from "../../components/osd-editor";
import { useOsd } from "../../components/use-osd";
import { defaultSettings, loadSettings, saveSettings } from "../../modules/input/settings";
export default function ControlsPage() {
  const localize = useLabel();
  const tr = useTranslations();
  const osd = useOsd();
  const [settings, setSettings] = useState(defaultSettings),
    [message, setMessage] = useState(""),
    [loaded, setLoaded] = useState(false);
  useEffect(() => {
    loadSettings()
      .then(setSettings)
      .catch((error) => setMessage(String(error)))
      .finally(() => setLoaded(true));
  }, []);
  return (
    <div className="home-shell">
      <SiteHeader />
      <main id="main" className="controls-page">
        <h1>{tr("controlsDisplay")}</h1>
        <p>{tr("chooseHowYouFlyPreferencesAreSaved")}</p>
        <OsdButton store={osd} shortcut />
        {loaded ? (
          <>
            <ControlSettings value={settings} onChange={setSettings} />
            <Button
              className="save-button"
              onClick={async () => {
                try {
                  await saveSettings(settings);
                  track({ event: "feature_used", feature: "settings_saved" });
                  setMessage("Preferences saved on this device.");
                } catch {
                  setMessage("Could not save preferences. Check storage access and field values.");
                }
              }}
            >
              {tr("savePreferences")}
            </Button>
          </>
        ) : (
          <p role="status">{tr("loadingPreferences")}</p>
        )}
        <p role="status">{localize(message)}</p>
      </main>
    </div>
  );
}
