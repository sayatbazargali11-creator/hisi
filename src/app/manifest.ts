import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HiSi", short_name: "HiSi", description: "Қазақстан тарихының видеосабақтары мен тапсырмалары", lang: "kk", start_url: "/app", scope: "/", display: "standalone", background_color: "#ffffff", theme_color: "#ffffff", categories: ["education", "games"],
    icons: [{ src: "/brand/mark-192.png", sizes: "192x192", type: "image/png" }, { src: "/brand/mark-512.png", sizes: "512x512", type: "image/png" }, { src: "/brand/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" }],
    shortcuts: [{ name: "Менің курстарым", url: "/videos" }, { name: "Материалдар", url: "/ubt" }, { name: "Ойындар", url: "/play" }],
  };
}
