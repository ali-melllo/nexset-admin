import type { Metadata, Viewport } from "next";
import Providers from "@/components/providers";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "NEXSET Admin", template: "%s · NEXSET Admin" }, description: "Control panel for the NEXSET volleyball app.", robots: { index: false, follow: false },
  applicationName: "NEXSET Admin", appleWebApp: { capable: true, title: "NEXSET Admin", statusBarStyle: "black-translucent" }, icons: { icon: "/icons/icon-192.png", apple: "/icons/apple-touch-icon.png" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#0d0d10" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en" suppressHydrationWarning><body><Providers>{children}</Providers></body></html>;
}
