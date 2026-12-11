import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Lets a phone on the local network load the dev server (`npm run dev`).
  allowedDevOrigins: ["10.23.23.*"],
};

export default nextConfig;
