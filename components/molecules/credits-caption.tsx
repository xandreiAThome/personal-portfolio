import distances from "@/data/sky/deep-sky-distances.json";
import { cn } from "@/lib/utils";

/** The data sources of the sky. See data/sky/README.md for their licenses. */
const SKY_CREDITS = [
  {
    label: "Stars: HYG Database v4.4 (CC BY-SA 4.0)",
    href: "https://www.astronexus.com/projects/hyg",
  },
  {
    label: "Constellation lines: d3-celestial by Olaf Frohn (BSD-3-Clause)",
    href: "https://github.com/ofrohn/d3-celestial",
  },
  {
    label: "Deep-sky objects: OpenNGC by Mattia Verga (CC BY-SA 4.0)",
    href: "https://github.com/mattiaverga/OpenNGC",
  },
  {
    label: "Sun, Moon and planets: Astronomy Engine by Don Cross (MIT)",
    href: "https://github.com/cosinekitty/astronomy",
  },
];

/** The papers of the deep-sky distances. Several objects can share one paper. */
const DISTANCE_CREDITS = [
  ...new Map(
    Object.values(distances).map(({ cite, url }) => [url, { label: cite, href: url }]),
  ).values(),
];

/**
 * The data credits and the copyright, set as a small mono caption, like the
 * caption under a plate in a star atlas.
 */
export function CreditsCaption({ className }: { className?: string }) {
  const currentYear = new Date().getFullYear();

  return (
    <div className={cn("font-mono text-[10px] leading-relaxed text-muted-foreground", className)}>
      <p className="data-label mb-1.5 text-[10px] text-foreground/80">
        The Milky Way, seen from outside · procedural, no image texture
      </p>
      <p>
        Sky data: <CreditLinks credits={SKY_CREDITS} />.
      </p>
      <p>
        Deep-sky distances: <CreditLinks credits={DISTANCE_CREDITS} />.
      </p>
      <p className="data-label mt-1.5 text-[10px]">© {currentYear} xandrei@home Cosmic Portfolio</p>
    </div>
  );
}

function CreditLinks({ credits }: { credits: readonly { label: string; href: string }[] }) {
  return credits.map(({ label, href }, index) => (
    <span key={href}>
      {index > 0 && " · "}
      <a
        href={href}
        target="_blank"
        rel="noopener noreferrer"
        className="underline decoration-hairline underline-offset-2 hover:text-accent focus-visible:text-accent focus-visible:outline-none"
      >
        {label}
      </a>
    </span>
  ));
}
