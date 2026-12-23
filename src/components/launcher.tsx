"use client";
import { useTranslations } from "next-intl";
import { Account, Banner, Privacy, trialLabel } from "@/platform/home";
import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, GraduationCap, MapPin, Play, SlidersHorizontal } from "lucide-react";
import { defaultMap, defaultDrone } from "@/modules/catalog/state";
import { publicAsset } from "@/modules/catalog/public";
import { SiteHeader } from "./site-header";
export default function Launcher({ limited = false, signedIn = false }: { limited?: boolean; signedIn?: boolean }) {
  const tr = useTranslations();
  const map = defaultMap(),
    drone = defaultDrone(true);
  return (
    <div className="launcher">
      {map && (
        <Image
          className="launcher-scene"
          src={publicAsset(map.hero ?? map.cover)}
          alt=""
          fill
          preload
          unoptimized
        />
      )}
      <SiteHeader />
      <main id="main">
        <div className="launch-copy">
          <div className="location-kicker">
            <MapPin size={16} /> {limited && !signedIn ? tr(trialLabel) : tr("freeFlight2")}
          </div>
          <h1>
            {map?.name ?? "FlyGround"}
            <span>.</span>
          </h1>
          <p>{tr("practiceFpvDroneFlightInYourBrowser")}</p>
          <div className="launch-links">
            {map && defaultDrone() && (
              <Link className="fly-now" href="/fly" prefetch={false}>
                <Play size={18} fill="currentColor" />
                {tr("flyNow")}
              </Link>
            )}
            {drone?.lesson && defaultMap(true)?.lesson && (
              <Link href={"/fly?exercise=takeoff&drone=" + drone.id} prefetch={false}>
                <GraduationCap size={21} />
                {tr("firstLesson")}
              </Link>
            )}
          </div>
          {limited && <Account signedIn={signedIn} />}
        </div>
      </main>
      <Banner />
      <footer>
        <Link href="/controls">
          <SlidersHorizontal size={17} />
          {tr("controlsDisplay")}
        </Link>
        <Privacy />
        <Link href="/maps">
          {tr("changeMap")} <ArrowUpRight size={17} />
        </Link>
      </footer>
    </div>
  );
}
