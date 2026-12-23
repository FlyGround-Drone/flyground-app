"use client";

import Image from "next/image";
import { catalog, defaultDrone, defaultMap } from "@/modules/catalog/state";
import { publicAsset } from "@/modules/catalog/public";
import { useTranslations } from "next-intl";
import { AccountButton, extraGroups, extraPages } from "@/platform/navigation";

import { LanguageMenu } from "@/components/preferences";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import {
  Menu,
  Warehouse,
  Navigation,
  Map,
  History,
  GraduationCap,
  SlidersHorizontal,
  ArrowUpRight,
} from "lucide-react";
import { Brand } from "@flyground/editor/components/brand";
import { Button } from "@flyground/editor/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@flyground/editor/components/ui/dialog";

const shortcuts = [
  { href: "/fly", label: "navFly", icon: Navigation, image: "flight" },
  { href: "/drones", label: "aircraftHangar", icon: Warehouse, image: "aircraft" },
  { href: "/maps", label: "maps", icon: Map, image: "places" },
] as const;
const practice = [
  { href: "/training", label: "learn", icon: GraduationCap },
  { href: "/replays", label: "replays", icon: History },
  ...extraPages,
] as const;
const groups = [
  {
    title: "navPractice",
    links: [...practice, { href: "/controls", label: "controlsDisplay", icon: SlidersHorizontal }],
  },
  ...extraGroups,
] as const;
const destinations = [...shortcuts, ...practice];
export function SiteHeader() {
  const tr = useTranslations();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const art = {
    flight: defaultMap()?.cover,
    aircraft: defaultDrone()?.cover,
    places: catalog.maps[1]?.cover ?? defaultMap()?.cover,
  };
  const active = (href: string) =>
    pathname === href || pathname.startsWith(`${href}/`) || (href === "/maps" && pathname === "/create");
  return (
    <header className="site-header">
      <Brand />
      <nav className="primary-navigation" aria-label={tr("mainNavigation")}>
        {destinations.map(({ href, label, icon: Icon }) => (
          <Link
            key={href}
            href={href}
            prefetch={href === "/fly" ? false : null}
            aria-current={active(href) ? "page" : undefined}
          >
            <Icon size={16} aria-hidden />
            {tr(label)}
          </Link>
        ))}
      </nav>
      <div className="nav-actions">
        {pathname.startsWith("/drones") && <LanguageMenu inline />}
        <AccountButton />
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild>
            <Button variant="ghost" className="navigation-toggle">
              <Menu size={18} aria-hidden="true" />
              <span className="desktop-menu-label">{tr("more")}</span>
              <span className="mobile-menu-label">{tr("menu")}</span>
            </Button>
          </DialogTrigger>
          <DialogContent className="navigation-dialog">
            <DialogHeader>
              <DialogTitle>{tr("exploreFlyground")}</DialogTitle>
              <DialogDescription>{tr("flyPracticeOrMakeItYourOwn")}</DialogDescription>
            </DialogHeader>
            <nav aria-label={tr("allPages")} className="navigation-list">
              <div className="nav-shortcuts">
                {shortcuts.map(({ href, label, image, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    prefetch={false}
                    aria-current={active(href) ? "page" : undefined}
                    onClick={(event) => {
                      if (!event.defaultPrevented) setOpen(false);
                    }}
                  >
                    {art[image] && <Image unoptimized fill src={publicAsset(art[image])} alt="" />}
                    <span>
                      <Icon size={17} aria-hidden />
                      {tr(label)}
                    </span>
                  </Link>
                ))}
              </div>
              {groups.map(({ title, links }) => (
                <div key={title} className="nav-section">
                  <h3>{tr(title)}</h3>
                  {links.map(({ href, label, icon: Icon }) => (
                    <Link
                      key={href}
                      href={href}
                      aria-current={active(href) ? "page" : undefined}
                      onClick={(event) => {
                        if (!event.defaultPrevented) setOpen(false);
                      }}
                    >
                      <Icon aria-hidden size={18} />
                      {tr(label)}
                      <ArrowUpRight aria-hidden size={15} />
                    </Link>
                  ))}
                </div>
              ))}
            </nav>
          </DialogContent>
        </Dialog>
      </div>
    </header>
  );
}
