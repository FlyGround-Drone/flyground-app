"use client";
import dynamic from "next/dynamic";
import "@flyground/editor/components/studio/studio.css";
const Studio = dynamic(() => import("./home"), { ssr: false });
const Align = dynamic(() => import("../map-editor"), { ssr: false });
export default function StudioEntry({ query, user, limited }: {
  query: URLSearchParams; user: string; limited: boolean;
}) {
  return query.has("align") ? (
    <Align initialId={query.get("id") ?? undefined} />
  ) : (
    <Studio user={user} params={query} limited={limited} />
  );
}
