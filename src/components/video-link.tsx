import { useTranslations } from "next-intl";
import type { Snapshot } from "../modules/sim/contracts";

export function VideoLink({ snapshot, ended }: { snapshot: Snapshot | null; ended?: "water" | "signal" }) {
  const tr = useTranslations();
  const signal = snapshot?.signal ?? 1;
  const wet = snapshot?.immersion ?? 0;
  if (ended) return <div className="video-loss" aria-hidden="true" />;
  if (wet > 0)
    return <div className="video-loss submerged" style={{ opacity: 0.6 + wet * 0.4 }} aria-hidden="true" />;
  if (signal >= 1) return null;
  const critical = signal < 1 / 6;
  return (
    <>
      <div
        aria-hidden="true"
        className={`video-loss breakup ${signal < 0.5 ? "weak" : ""}`}
        style={{ opacity: 1 - signal }}
      />
      <div className="link-warning" role="status">
        {critical ? tr("signalCritical") : tr("weakSignal")} {tr("turnBackOrDescend")}
      </div>
    </>
  );
}
