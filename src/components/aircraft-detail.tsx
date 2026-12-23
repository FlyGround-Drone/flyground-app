import { aircraftCover, hasDetails } from "@/platform/aircraft";
import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import dynamic from "next/dynamic";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { ArrowUpRight, Copy, Download, Navigation, PencilLine } from "lucide-react";
import { DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@flyground/editor/components/ui/dialog";
import { Button } from "@flyground/editor/components/ui/button";
import { frames, motors } from "../modules/drones/parts";
import type { Aircraft } from "../modules/drones/discovery";
import { speedProfile } from "../modules/drones/series";
import { exportBuild } from "@/modules/drones/storage";
import { downloadText } from "@flyground/editor/lib/download";

const AircraftPreview = dynamic(() => import("./aircraft-preview"), {
  ssr: false,
  loading: function Loading(){const tr = useTranslations();return <p className="viewer-loading skeleton">{tr("preparingAircraft")}</p>;},
});

export function AircraftImage({ item }: { item: Aircraft }) {
  const cover = aircraftCover(item);
  return cover ? (
    <Image width={550} height={362} unoptimized src={cover} alt="" />
  ) : (
    <Navigation size={66} />
  );
}
export function AircraftLinks({ item, full = false }: { item: Aircraft; full?: boolean }) {
  const tr = useTranslations();
  const { build, mine } = item;
  const query = build.id;
  return (
    <div className="aircraft-links">
      {!build.needsReview && (
        <Button asChild>
          <Link prefetch={false} aria-label={tr("flyThisDrone")} href={"/fly?drone=" + query}>
            <Navigation size={15} />
            {full ? tr("flyThisDrone") : tr("fly")}
          </Link>
        </Button>
      )}
      <Button asChild variant="outline">
        <Link
          prefetch={false}
          title={mine ? tr("edit") : tr("customize")}
          aria-label={mine ? tr("edit") : tr("customize")}
          href={"/drones/edit?id=" + query + (mine ? "" : "&duplicate=1")}
        >
          <PencilLine size={15} />
          {(mine || full) && (mine ? tr("edit") : tr("customize"))}
        </Link>
      </Button>
    </div>
  );
}
export function ManageAircraft({ item, remove }: { item: Aircraft; remove?: () => void }) {
  const localize = useLabel();
  const tr = useTranslations();
  const { id } = item.build;
  const [error, setError] = useState("");
  return (
    <details className="disclosure manage-aircraft">
      <summary>{tr("manageAircraft")}</summary>
      <div className="card-actions">
        <Link prefetch={false} href={"/drones/edit?id=" + id + "&duplicate=1"}>
          <Copy size={14} /> {tr("duplicate")}
        </Link>
        <button
          type="button"
          onClick={async () => {
            try {
              downloadText(id + ".json", await exportBuild(id));
            } catch (e) {
              setError(String(e));
            }
          }}
        >
          <Download size={14} /> {tr("export")}
        </button>
        {remove && (
          <button type="button" onClick={remove}>
            {tr("remove")}
          </button>
        )}
      </div>
      {error && <p role="alert">{localize(error)}</p>}
    </details>
  );
}
export function AircraftDetail({ item, restoreFocus }: { item: Aircraft; restoreFocus: () => void }) {
  const localize = useLabel();
  const tr = useTranslations();
  const { build, entry, brand, use, level, grams, assist, model } = item;
  const p = build.profile,
    parts = p.parts;
  const [tilt, setTilt] = useState(build.camera.tilt);
  const axes = entry?.lens.axes;
  return (
    <DialogContent
      className="aircraft-detail"
      onCloseAutoFocus={(e) => {
        e.preventDefault();
        restoreFocus();
      }}
    >
      <DialogHeader>
        <span className="estimate-tag">
          {brand} · {localize(item.family)} · {localize(use)}
        </span>
        <DialogTitle>{p.name}</DialogTitle>
        <DialogDescription>
          {localize(level)} · {localize(assist)} · {grams} {tr("gAllUp")}
        </DialogDescription>
      </DialogHeader>
      <div className="aircraft-specs">
        <div>
          {parts || p.catalog ? (
            <AircraftPreview
              profile={p}
              tilt={tilt}
              fallback={
                <>
                  <AircraftImage item={item} />
                  <p className="field-hint">{tr("text3dViewUnavailableShowingTheStockModel")}</p>
                </>
              }
            >
              {!!axes && entry && (
                <label className="field">
                  {tr("previewCameraTilt")} {tilt}°
                  <input
                    type="range"
                    min={entry.lens.min}
                    max={entry.lens.max}
                    value={tilt}
                    onChange={(e) => setTilt(Number(e.target.value))}
                  />
                </label>
              )}
            </AircraftPreview>
          ) : (
            <p>{tr("legacyAirframeGeometryAvailableInTheWorkshop")}</p>
          )}
        </div>
        <div>
          <dl>
            <div>
              <dt>{tr("battery")}</dt>
              <dd>
                {p.battery.cells}{tr("s")} {p.battery.capacityMah} mAh
              </dd>
            </div>
            {parts && (
              <>
                <div>
                  <dt>{tr("motors")}</dt>
                  <dd>
                    {motors[parts.motor].name} · {parts.kv} KV
                  </dd>
                </div>
                <div>
                  <dt>{tr("propellers")}</dt>
                  <dd>
                    {item.propeller && item.propeller + " · "}
                    {parts.diameter} {tr("mm")} {parts.blades} {tr("blades")} {parts.pitch}{tr("pitch")}
                  </dd>
                </div>
              </>
            )}
            <div>
              <dt>{tr("camera")}</dt>
              <dd>
                {axes ? axes + "-axis" : tr("fixed")} · {build.camera.fov}{tr("verticalView")}
              </dd>
            </div>
            <div>
              <dt>{tr("rollPitch")}</dt>
              <dd>
                {build.tuning.roll_rate_max} / {build.tuning.pitch_rate_max} °/s
              </dd>
            </div>
          </dl>
          {entry && entry.speeds.length > 0 && (
            <div className="profile-summary">
              <strong>
                {tr("speedProfiles")}{build.region === "eu" ? tr("eu") : build.region ? tr("international") : ""}
              </strong>
              {entry.speeds.map((x, i) => (
                <span key={x.name}>
                  {localize(x.name)} <b>{speedProfile(entry, i, build.region).horizontal} m/s</b>
                </span>
              ))}
              {entry.manual && (
                <span>
                  {tr("manual")}{" "}
                  <b>
                    {build.region === "international" ? entry.manual : (entry.euManual ?? entry.manual)} m/s
                  </b>
                </span>
              )}
            </div>
          )}
          <p className="field-hint">
            {tr("flightBehaviorComponentDataAndTuningAre")}{" "}
            {model && hasDetails(model) && (
              <a href={frames[model].url} target="_blank" rel="noopener noreferrer">
                {tr("manufacturerReference")} <ArrowUpRight size={14} />
              </a>
            )}
          </p>
          <ManageAircraft item={item} />
          <AircraftLinks item={item} full />
        </div>
      </div>
    </DialogContent>
  );
}
