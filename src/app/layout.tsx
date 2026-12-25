import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { Boot } from "@/components/boot";
import { Presence } from "@/components/presence";
import { Motion } from "@/components/shell";
import "./globals.css";

const text = "Қазақстан тарихынан қысқа видеосабақтар: көр, тапсырмасын орында, нәтижеңді бірден біл. 9–11-сынып оқушылары мен ҰБТ тапсыратындарға.";

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000"),
  title: { default: "HiSi: Қазақстан тарихының видеосабақтары", template: "%s · HiSi" },
  description: text,
  applicationName: "HiSi",
  appleWebApp: { capable: true, title: "HiSi", statusBarStyle: "default" },
  icons: { icon: [{ url: "/brand/mark-64.png", sizes: "64x64", type: "image/png" }, { url: "/brand/mark-192.png", sizes: "192x192", type: "image/png" }], apple: "/brand/mark-180.png" },
  openGraph: { type: "website", locale: "kk_KZ", siteName: "HiSi", title: "Тарихты жаттама. Түсін.", description: text },
  formatDetection: { telephone: false },
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#ffffff" };

export default function RootLayout({ children }: { children: ReactNode }) {
  return <html lang="kk" data-scroll-behavior="smooth"><body><Motion><Boot /><Presence />{children}</Motion></body></html>;
}
