"use client";
import { useMemo } from "react";
import StudioEntry from "./entry";
export default function Create({ initialQuery }: { initialQuery: string }) {
  const query = useMemo(() => new URLSearchParams(initialQuery), [initialQuery]);
  return <StudioEntry query={query} user="local" limited={false} />;
}
