"use client";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import { useState } from "react";
import { PARAMETERS, importTuning, exportTuning, type Tuning, type TuningImport } from "../modules/sim/tuning";
import { downloadText } from "@flyground/editor/lib/download";
import { Button } from "@flyground/editor/components/ui/button";

export function TuningEditor({ value, onChange }: { value: Tuning; onChange: (tuning: Tuning) => void }) {
  const localize = useLabel();
  const tr = useTranslations();
  const [report, setReport] = useState<TuningImport | null>(null),
    [message, setMessage] = useState("");
  return (
    <section className="tuning-editor">
      <p className="field-hint">
        {tr("adjustStickResponseStabilizationSmoothingAndPower")}
      </p>
      {value.rate_curve !== undefined && (
        <fieldset>
          <legend>{tr("stickResponse")}</legend>
          <label className="field">
            {tr("rateCurve")}
            <select
              value={value.rate_curve}
              onChange={(event) => onChange({ ...value, rate_curve: Number(event.target.value) })}
            >
              <option value="2">{tr("actual")}</option>
              <option value="1">{tr("classic")}</option>
            </select>
          </label>
          <div className="parameter-grid rate-grid">
            {["roll", "pitch", "yaw"].map((axis) => (
              <div key={axis}>
                <h3>{localize(axis)}</h3>
                {(value.rate_curve === 2
                  ? ["center", "rate_max", "expo"]
                  : ["superexpo", "rate_max", "expo"]
                ).map((key) => {
                  const name = axis + "_" + key,
                    spec = PARAMETERS.find((s) => s.name === name);
                  const label =
                    key === "center"
                      ? "Center (°/s)"
                      : key === "rate_max"
                        ? "Maximum (°/s)"
                        : key === "expo"
                          ? "Expo"
                          : "Super rate";
                  return (
                    <label key={name} className="field">
                      {localize(label)}
                      <input
                        aria-label={localize(axis)+" "+localize(label)}
                        name={name}
                        type="number"
                        step="any"
                        min={spec?.min ?? 0}
                        max={spec?.max ?? 1200}
                        required
                        value={Number.isFinite(value[name]) ? value[name] : ""}
                        onChange={(e) => onChange({ ...value, [name]: e.currentTarget.valueAsNumber })}
                      />
                    </label>
                  );
                })}
              </div>
            ))}
          </div>
          <p className="field-hint">
            {tr("inAcroTheseRatesSetRotationSpeed")}
          </p>
        </fieldset>
      )}
      {Array.from(
        new Set(
          PARAMETERS.filter((p) => !value.rate_curve || p.group !== "Stick response").map((p) => p.group),
        ),
      ).map((group) => (
        <details key={group} className="expert-settings">
          <summary>{localize(group)}</summary>
          <div className="parameter-grid">
            {PARAMETERS.filter((p) => p.group === group).map((p) => (
              <label className="field" key={p.name}>
                {localize(p.label)}
                <input
                  name={p.name}
                  type="number"
                  min={p.min}
                  max={p.max}
                  step={p.step}
                  value={Number.isFinite(value[p.name]) ? value[p.name] : ""}
                  onChange={(e) => onChange({ ...value, [p.name]: e.currentTarget.valueAsNumber })}
                />
                <small>
                  {p.min}–{p.max}
                </small>
              </label>
            ))}
          </div>
        </details>
      ))}
      <details className="expert-settings">
        <summary>{tr("importExportFlightSettings")}</summary>
        <p className="field-hint">
          {tr("useACurrentFlygroundSettingsExportOlder")}
        </p>
        <label className="field">
          {tr("flightSettingsFile")}
          <input
            type="file"
            accept=".json"
            onChange={async (e) => {
              const element = e.currentTarget,
                file = element.files?.[0];
              if (!file) return;
              try {
                if (file.size > 64000) {
                  setReport(null);
                  setMessage("Settings files are limited to 64 KB.");
                  return;
                }
                setReport(importTuning(await file.text()));
                setMessage("");
              } catch {
                setReport(null);
                setMessage("Could not read the settings file.");
              } finally {
                element.value = "";
              }
            }}
          />
        </label>
        {report && (
          <div className="import-report" role="status">
            {report.error ? (
              <p>{localize(report.error)}</p>
            ) : (
              <>
                <p>{tr("flightSettingsAreReadyForReview")}</p>
                <Button
                  type="button"
                  onClick={() => {
                    if (report.tuning) {
                      if (!value.rate_curve && report.tuning.rate_curve) {
                        setMessage("These rates require a component aircraft.");
                        return;
                      }
                      onChange({ ...value, ...report.tuning });
                      setReport(null);
                      setMessage("Settings loaded into the draft. Save to apply.");
                    }
                  }}
                >
                  {tr("applyFlightSettings")}
                </Button>
              </>
            )}
          </div>
        )}
        <Button
          type="button"
          variant="outline"
          onClick={() => {
            try {
              downloadText("flyground-flight-settings.json", exportTuning(value));
            } catch {
              setMessage("Fix the invalid settings before exporting.");
            }
          }}
        >
          {tr("exportFlightSettings")}
        </Button>
      </details>
      {message && <p role="status">{localize(message)}</p>}
    </section>
  );
}
