import { LocalLanguage } from "@/components/local-language";
import { preferences } from "@flyground/editor/i18n/request";
import { PreferencesProvider } from "@/components/preferences";
import localFont from "next/font/local";
import "./globals.css";
import "@flyground/editor/app/site.css";
import "./flight.css";
import "@flyground/editor/app/preferences.css";
import "./hangar-ui.css";
import "./osd.css";
const manrope = localFont({
  src: "../../packages/editor/src/app/manrope.woff2",
  weight: "400 800",
  display: "swap",
  variable: "--font-manrope",
});
export async function generateMetadata() {
  const { messages } = await preferences();
  return { title: messages.siteTitle, description: messages.siteDescription };
}
export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const initial = await preferences();
  return (
    <html lang={initial.locale} className={manrope.variable}>
      <body>
        <PreferencesProvider initial={initial}>
          {children}
          <LocalLanguage />
        </PreferencesProvider>
      </body>
    </html>
  );
}
