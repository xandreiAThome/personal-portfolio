import { MetadataRoute } from "next";
import { BACKGROUND_HEX } from "@/lib/theme";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ellexandrei Esponilla | Cosmic Portfolio",
    short_name: "Cosmic Portfolio",
    description: "Explore my projects and journey through the cosmos of web development.",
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
