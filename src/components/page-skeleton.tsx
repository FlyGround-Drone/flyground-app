"use client";
import { useTranslations } from "next-intl";
export function PageSkeleton({
  kind = "grid",
  title,
}: {
  kind?: "grid" | "workshop" | "flight" | "line";
  title?: string;
}) {
  const tr = useTranslations();
  return (
    <div role="status" aria-busy="true" className={"page-skeleton placeholder-" + kind}>
      <span className="sr-only">{title ?? tr("loading")}</span>
      {Array.from({ length: kind === "grid" ? 3 : kind === "line" ? 1 : 2 }, (_, i) => (
        <div key={i} aria-hidden="true">
          <i className="skeleton" />
          <b className="skeleton" />
          <span className="skeleton" />
        </div>
      ))}
    </div>
  );
}
