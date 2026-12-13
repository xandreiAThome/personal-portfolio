import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { CONTACT_CAMERA_LIGHT_YEARS } from "@/features/sky/lib/layout";
import { formatCoordinates, MANILA } from "@/features/sky/lib/place";
import { deepSkyLightYears } from "@/features/sky/lib/readout";
import { BACKGROUND_HEX } from "@/features/site/lib/theme";

// Image metadata
export const alt = "Ellexandrei Esponilla | Cosmic Portfolio";
export const size = {
  width: 1200,
  height: 630,
};
export const contentType = "image/png";

/** The "Star chart" colors of app/globals.css, in sRGB, because the image renderer has no oklch. */
const COLORS = {
  background: BACKGROUND_HEX,
  foreground: "#f2efe6",
  muted: "#b5b1a4",
  hairline: "rgba(242, 239, 230, 0.18)",
  tick: "rgba(242, 239, 230, 0.6)",
  accent: "#e6b866",
};

// The fonts and the sky do not change, so read them once. The fonts are OFL
// licensed: see the license files in assets/og/.
const asset = (name: string) => readFile(join(process.cwd(), "assets/og", name));
const [serif, serifItalic, mono, sky] = await Promise.all([
  asset("instrument-serif-latin-400-normal.woff"),
  asset("instrument-serif-latin-400-italic.woff"),
  asset("jetbrains-mono-latin-400-normal.woff"),
  // A crop of public/scene-fallback.webp: the Home Sky above Manila.
  asset("sky.jpg"),
]);

const LABEL = {
  fontFamily: "JetBrains Mono",
  fontSize: 16,
  letterSpacing: "0.18em",
  textTransform: "uppercase",
  color: COLORS.muted,
} as const;

/** A short L at one corner of the frame. */
function Corner({ top, left }: { top: boolean; left: boolean }) {
  const line = `1px solid ${COLORS.tick}`;
  return (
    <div
      style={{
        position: "absolute",
        width: 14,
        height: 14,
        ...(top ? { top: -1, borderTop: line } : { bottom: -1, borderBottom: line }),
        ...(left ? { left: -1, borderLeft: line } : { right: -1, borderRight: line }),
      }}
    />
  );
}

/** The share image: a plate from a star atlas, with the sky above Manila behind the name. */
export default async function Image() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          background: COLORS.background,
          position: "relative",
        }}
      >
        <img
          src={`data:image/jpeg;base64,${sky.toString("base64")}`}
          width={1200}
          height={630}
          alt=""
          style={{ position: "absolute", top: 0, left: 0, opacity: 0.55 }}
        />
        <div
          style={{
            position: "absolute",
            top: 48,
            left: 48,
            right: 48,
            bottom: 48,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            border: `1px solid ${COLORS.hairline}`,
          }}
        >
          <Corner top left />
          <Corner top left={false} />
          <Corner top={false} left />
          <Corner top={false} left={false} />
          <div
            style={{
              ...LABEL,
              position: "absolute",
              top: -11,
              left: 28,
              padding: "0 12px",
              background: COLORS.background,
            }}
          >
            {`Fig. 00 · Manila · ${formatCoordinates(MANILA)}`}
          </div>
          <div
            style={{
              fontFamily: "Instrument Serif",
              fontSize: 112,
              lineHeight: 1,
              letterSpacing: "-0.02em",
              color: COLORS.foreground,
            }}
          >
            Ellexandrei Esponilla
          </div>
          <div
            style={{
              marginTop: 20,
              fontFamily: "Instrument Serif",
              fontStyle: "italic",
              fontSize: 44,
              color: COLORS.muted,
            }}
          >
            Cosmic Portfolio
          </div>
          <div
            style={{
              ...LABEL,
              position: "absolute",
              bottom: 28,
              left: 40,
              right: 40,
              display: "flex",
              justifyContent: "space-between",
            }}
          >
            <span>xandreiat.homes</span>
            <span style={{ color: COLORS.accent }}>0 km → ~{deepSkyLightYears(CONTACT_CAMERA_LIGHT_YEARS)}</span>
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Instrument Serif", data: serif, weight: 400, style: "normal" },
        { name: "Instrument Serif", data: serifItalic, weight: 400, style: "italic" },
        { name: "JetBrains Mono", data: mono, weight: 400, style: "normal" },
      ],
    },
  );
}
