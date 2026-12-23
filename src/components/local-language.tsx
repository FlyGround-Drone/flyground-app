"use client";
import { usePathname } from "next/navigation";
import { LanguageMenu } from "./preferences";
export function LocalLanguage() {
  const pathname = usePathname();
  return pathname !== "/fly" && !pathname.startsWith("/drones") && <LanguageMenu />;
}
