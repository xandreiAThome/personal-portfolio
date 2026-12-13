import { MetadataRoute } from "next";
import { BACKGROUND_HEX } from "@/features/site/lib/theme";
import { SITE_DESCRIPTION, SITE_TITLE } from "@/features/site/lib/site";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: SITE_TITLE,
    short_name: "Cosmic Portfolio",
    description: SITE_DESCRIPTION,
    start_url: "/",
    display: "standalone",
    background_color: BACKGROUND_HEX,
    theme_color: BACKGROUND_HEX,
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
