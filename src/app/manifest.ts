import type { MetadataRoute } from "next";
import { getWorkspaceConfig } from "@/lib/workspace";

export const dynamic = "force-dynamic";

export default async function manifest(): Promise<MetadataRoute.Manifest> {
  const config = await getWorkspaceConfig();
  const shortName =
    config.venueName.length > 16 ? config.venueName.slice(0, 16).trim() : config.venueName;

  return {
    name: `${config.venueName} — Ops Hub`,
    short_name: shortName,
    description: `Operacje, zadania, procesy i CRM dla ${config.venueName}`,
    start_url: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: config.accentColorHex || "#0f172a",
    orientation: "portrait-primary",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "maskable",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
