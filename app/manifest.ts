import { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Ellexandrei Esponilla | Cosmic Portfolio",
    short_name: "Cosmic Portfolio",
    description: "Explore my projects and journey through the cosmos of web development.",
    start_url: "/",
    display: "standalone",
    background_color: "#0a0518",
    theme_color: "#8b5cf6",
    icons: [
      {
        src: "/favicon.ico",
        sizes: "any",
        type: "image/x-icon",
      },
    ],
  };
}
