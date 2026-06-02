import { ImageResponse } from "next/og";
import fs from "fs";
import path from "path";

// Route segment config
export const runtime = "nodejs";

// Image metadata
export const alt = "Ellexandrei Esponilla | Cosmic Portfolio";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

export default async function Image() {
  // Read favicon and convert to base64
  let base64Favicon = "";
  try {
    const faviconPath = path.join(process.cwd(), "app/favicon.ico");
    const faviconData = fs.readFileSync(faviconPath);
    base64Favicon = `data:image/x-icon;base64,${faviconData.toString("base64")}`;
  } catch (error) {
    console.error("Error reading favicon:", error);
  }

  return new ImageResponse(
    (
      <div
        style={{
          background: "#0a0518",
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          alignItems: "center",
          justifyContent: "center",
          fontFamily: "sans-serif",
          color: "#ffffff",
          position: "relative",
        }}
      >
        {/* Deep space radial glow */}
        <div
          style={{
            position: "absolute",
            width: "600px",
            height: "600px",
            borderRadius: "50%",
            background: "radial-gradient(circle, rgba(139, 92, 246, 0.12) 0%, rgba(0, 0, 0, 0) 70%)",
            top: "50%",
            left: "50%",
            transform: "translate(-50%, -50%)",
          }}
        />

        {/* Central Logo and Orbits Wrapper */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "center",
            position: "relative",
            width: "500px",
            height: "220px",
            marginBottom: "24px",
          }}
        >
          {/* Orbit ring 1 (centered on logo) */}
          <div
            style={{
              position: "absolute",
              width: "400px",
              height: "400px",
              borderRadius: "50%",
              border: "1px solid rgba(255, 255, 255, 0.05)",
            }}
          />

          {/* Orbit ring 2 (centered on logo) */}
          <div
            style={{
              position: "absolute",
              width: "250px",
              height: "250px",
              borderRadius: "50%",
              border: "1px solid rgba(255, 255, 255, 0.08)",
            }}
          />

          {/* Star logo wrapper (instead of circle) */}
          <div
            style={{
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              position: "relative",
              width: "120px",
              height: "120px",
            }}
          >
            {/* The background Star */}
            <svg
              width="120"
              height="120"
              viewBox="0 0 24 24"
              fill="rgba(139, 92, 246, 0.12)"
              style={{
                position: "absolute",
                top: 0,
                left: 0,
                display: "flex",
                stroke: "rgba(139, 92, 246, 0.4)",
                strokeWidth: 0.5,
              }}
            >
              <path d="M12 2L15 9L22 12L15 15L12 22L9 15L2 12L9 9Z" />
            </svg>

            {/* Favicon inside the star */}
            <div
              style={{
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                position: "absolute",
                width: "48px",
                height: "48px",
              }}
            >
              {base64Favicon ? (
                <img
                  src={base64Favicon}
                  width={48}
                  height={48}
                  style={{ objectFit: "contain" }}
                  alt="Favicon"
                />
              ) : (
                <svg width="24" height="24" viewBox="0 0 24 24" fill="#8b5cf6" style={{ display: "flex" }}>
                  <path d="M12 2L15 9L22 12L15 15L12 22L9 15L2 12L9 9Z" />
                </svg>
              )}
            </div>
          </div>
        </div>

        {/* Title */}
        <div
          style={{
            fontSize: "56px",
            fontWeight: 800,
            letterSpacing: "-0.04em",
            marginBottom: "12px",
            background: "linear-gradient(to right, #ffffff, #a78bfa)",
            backgroundClip: "text",
            color: "transparent",
          }}
        >
          Ellexandrei Esponilla
        </div>

        {/* Subtitle */}
        <div
          style={{
            fontSize: "20px",
            fontWeight: 500,
            color: "rgba(255, 255, 255, 0.5)",
            letterSpacing: "0.15em",
            textTransform: "uppercase",
          }}
        >
          Cosmic Portfolio & Space of Web Development
        </div>

        {/* Brand name */}
        <div
          style={{
            position: "absolute",
            bottom: "40px",
            display: "flex",
            alignItems: "center",
            gap: "8px",
            fontSize: "14px",
            color: "rgba(255, 255, 255, 0.3)",
            letterSpacing: "0.05em",
          }}
        >
          <svg width="12" height="12" viewBox="0 0 24 24" fill="#8b5cf6" style={{ display: "flex" }}>
            <path d="M12 2L15 9L22 12L15 15L12 22L9 15L2 12L9 9Z" />
          </svg>
          <span>xandreiat.homes</span>
        </div>
      </div>
    ),
    {
      ...size,
    }
  );
}
