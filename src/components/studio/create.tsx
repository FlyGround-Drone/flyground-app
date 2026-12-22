"use client";
import dynamic from "next/dynamic";
import { useMemo } from "react";
import "./studio.css";
const Studio = dynamic(() => import("./home"), { ssr: false });
const Align = dynamic(() => import("../map-editor"), { ssr: false });
export default function Create({ initialQuery }: { initialQuery: string }) {
  const query = useMemo(() => new URLSearchParams(initialQuery), [initialQuery]);
  return query.has("align") ? (
    <Align initialId={query.get("id") ?? undefined} />
  ) : (
    <Studio user="local" params={query} limited={false} />
  );
}
