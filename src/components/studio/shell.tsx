import { SiteHeader } from "../site-header";
import type { ReactNode } from "react";
export function StudioShell({ title, intro, children }: { title: string; intro: string; children: ReactNode }) {
  return <div className="home-shell">
    <SiteHeader />
    <main id="main" className="library-main">
      <div className="library-heading"><div><h1>{title}</h1><p>{intro}</p></div></div>
      {children}
    </main>
  </div>;
}
