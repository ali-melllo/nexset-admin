import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Haikyuu Admin", short_name: "Haikyuu Admin", description: "Control panel for the Haikyuu volleyball app.", id: "/", start_url: "/", scope: "/", display: "standalone", orientation: "portrait",
    background_color: "#0d0d10", theme_color: "#0d0d10", categories: ["business", "productivity"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [{ name: "Payments", url: "/payments", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }, { name: "Games", url: "/r/games", icons: [{ src: "/icons/icon-192.png", sizes: "192x192" }] }],
  };
}
