import { useLabel } from "../i18n/labels";
import { useTranslations } from "next-intl";
import type { DroneBuild } from "../modules/drones/schema";
import { describeAircraft } from "../modules/drones/discovery";
import { seriesEntry, speedProfile } from "../modules/drones/series";
import { PARAMETERS } from "../modules/sim/tuning";

export function AircraftComparison({ selected }: { selected: DroneBuild[] }) {
  const localize = useLabel();
  const tr = useTranslations();
  const compareRows: [string, (b: DroneBuild) => string | number][] = [
    ["Brand", (b) => describeAircraft(b).brand],
    ["Use", (b) => describeAircraft(b).use],
    ["All-up mass (g)", (b) => Number((b.profile.massKg * 1000).toFixed(2))],
    ["Cells", (b) => b.profile.battery.cells],
    ["Capacity (mAh)", (b) => b.profile.battery.capacityMah],
    ["Camera tilt (°)", (b) => b.camera.tilt],
    ["Field of view (°)", (b) => b.camera.fov],
    [
      "Speed profile",
      (b) => {
        const s = seriesEntry(b.profile.parts?.model);
        if (!s || b.speedProfile === undefined) return "—";
        const speed = speedProfile(s, b.speedProfile, b.region);
        return localize(speed.name) + " · " + speed.horizontal + " m/s";
      },
    ],
    ["Variant", (b) => b.region ?? "—"],
    ["Motor KV", (b) => b.profile.parts?.kv ?? "—"],
    [
      "Propeller",
      (b) =>
        b.profile.parts
          ? b.profile.parts.diameter + " mm × " + b.profile.parts.pitch + " in × " + b.profile.parts.blades
          : "—",
    ],
    ["Thrust per motor at full voltage (N)", (b) => b.profile.maxThrustN.toFixed(2)],
    [
      "Rate curve",
      (b) => (b.tuning.rate_curve === 2 ? "Actual" : b.tuning.rate_curve === 1 ? "Classic" : "Legacy"),
    ],
    ...["roll", "pitch", "yaw"].map(
      (a) =>
        [
          tr("centerRate", { axis: localize(a) }),
          (b: DroneBuild) => (b.tuning.rate_curve === 2 ? b.tuning[a + "_center"] : "—"),
        ] as [string, (b: DroneBuild) => number | string],
    ),
    [
      "Inertia (kg m²)",
      (b) =>
        Object.values(b.profile.inertiaKgM2)
          .map((v) => v.toPrecision(3))
          .join(" / "),
    ],
    [
      "Center of mass (m)",
      (b) =>
        Object.values(b.profile.centerOfMassFrd)
          .map((v) => v.toFixed(4))
          .join(" / "),
    ],
    ["Mode / assistance", (b) => `${localize(b.mode)} / ${localize(b.assistance)}`],
    ...PARAMETERS.map(
      (p) =>
        [
          p.label,
          (b: DroneBuild) =>
            b.tuning.rate_curve === 2 && p.name.endsWith("superexpo")
              ? "—"
              : Number(b.tuning[p.name].toFixed(3)),
        ] as [string, (b: DroneBuild) => number | string],
    ),
  ];
  return (
    <section className="comparison-section" id="comparison" tabIndex={-1}>
      <h2>{tr("compareConfigurations")}</h2>
      <p>{tr("theseSettingsDescribeTheSavedConfigurationsPerformance")}</p>
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th scope="col">{tr("parameter")}</th>
              {selected.map((b) => (
                <th scope="col" key={b.id}>
                  {b.profile.name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {compareRows.map(([label, read]) => (
              <tr key={label}>
                <th scope="row">{localize(label)}</th>
                {selected.map((b) => (
                  <td key={b.id}>{localize(String(read(b)))}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
