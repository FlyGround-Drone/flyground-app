"use client";
import { useState } from "react";
import { useTranslations } from "next-intl";
import { Box, RotateCcw } from "lucide-react";
import { neutral, type Alignment } from "../modules/drones/hangar";
import { importVisual, type Visual } from "@/modules/drones/visual";
import { Button } from "@flyground/editor/components/ui/button";

export function AppearanceFields({
  value,
  change,
  loading,
}: {
  value: Visual;
  change: (visual: Visual) => void;
  loading: (busy: boolean) => void;
}) {
  const tr = useTranslations();
  const [error, setError] = useState(false);
  const alignment = value.alignment ?? value.appearance ?? neutral;
  const adjust = (patch: Partial<Alignment>) => {
    const next = { ...alignment, ...patch };
    change(
      value.appearance
        ? { ...value, appearance: { ...value.appearance, ...next } }
        : { ...value, alignment: next },
    );
  };
  return (
    <fieldset className="appearance-fields">
      <legend>
        <Box size={18} />
        {tr("droneAppearance")}
      </legend>
      <p>{tr("modelHint")}</p>
      <label className="field">
        {tr("importVisual")}
        <input
          type="file"
          multiple
          accept=".glb,.gltf,.bin,.png,.jpeg,.jpg"
          onChange={async (event) => {
            const files = Array.from(event.currentTarget.files ?? []);
            event.currentTarget.value = "";
            if (!files.length) return;
            loading(true);
            setError(false);
            try {
              change({ file: await importVisual(files), alignment: neutral });
            } catch {
              setError(true);
            } finally {
              loading(false);
            }
          }}
        />
      </label>
      {error && <p role="alert">{tr("badModel")}</p>}
      {(value.file || value.appearance?.custom) && (
        <>
          <div className="parameter-grid">
            {(["yaw", "pitch", "roll", "scale"] as const).map((key) => {
              const scale = key === "scale",
                n = alignment[key];
              return (
                <label className="field" key={key}>
                  {tr(
                    (
                      {
                        yaw: "modelYaw",
                        pitch: "modelPitch",
                        roll: "modelRoll",
                        scale: "modelScale",
                      } as const
                    )[key],
                  )}{" "}
                  · {scale ? Math.round(n * 100) + "%" : n + "°"}
                  <input
                    type="range"
                    min={scale ? 0.5 : -180}
                    max={scale ? 1.5 : 180}
                    step={scale ? 0.01 : 1}
                    value={n}
                    onChange={(event) => adjust({ [key]: Number(event.target.value) })}
                  />
                </label>
              );
            })}
          </div>
          <Button variant="outline" type="button" onClick={() => change({})}>
            <RotateCcw />
            {tr("resetModel")}
          </Button>
        </>
      )}
    </fieldset>
  );
}
