import distances from "@/data/sky/deep-sky-distances.json";
import { Popover, PopoverAnchor, PopoverContent, PopoverTrigger } from "@/shared/ui/popover";
import { cn } from "@/shared/lib/utils";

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
  {
    label: "Earth maps: NASA Earth Observatory (Blue Marble, Black Marble)",
    href: "https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/",
  },
  {
    label: "Mercury map: NASA/JHU APL/Carnegie Institution of Washington (MESSENGER, PIA17386)",
    href: "https://photojournal.jpl.nasa.gov/catalog/PIA17386",
  },
  {
    label: "Venus and Mars maps: NASA 3D Resources",
    href: "https://github.com/nasa/NASA-3D-Resources",
  },
  {
    label: "Jupiter map: NASA/JPL/Space Science Institute (Cassini, PIA07782)",
    href: "https://photojournal.jpl.nasa.gov/catalog/PIA07782",
  },
  {
    label: "Milky Way map: NASA/JPL-Caltech/R. Hurt (SSC/Caltech, ssc2008-10a1)",
    href: "https://www.spitzer.caltech.edu/image/ssc2008-10a1-the-milky-way-galaxy",
  },
  {
    label: "Pillars of Creation (M16) image: NASA, ESA, CSA, STScI (JWST NIRCam)",
    href: "https://esawebb.org/images/weic2216a/",
  },
  {
    label: "Pillars of Creation (M16) 3D model: Leah Hustak & Ralf Crawford (STScI / NASA's Universe of Learning)",
    href: "https://science.nasa.gov/asset/webb/pillars-of-creation-model-for-3d-printing/",
  },
];

/** A paper of a deep-sky distance. */
export interface DistanceSource {
  cite: string;
  url: string;
}

/** The papers of the deep-sky distances, each once. Several objects can share one paper. */
function distanceCredits(sources: readonly DistanceSource[]) {
  return [...new Map(sources.map(({ cite, url }) => [url, { label: cite, href: url }])).values()];
}

/**
 * The caption under the galaxy, like the caption under a plate in a star
 * atlas: what the image shows, and the copyright. The data credits open from
 * the "Sources" button in a small panel, so they do not crowd the caption.
 */
export function CreditsCaption({
  astrophotoDistances = [],
  className,
}: {
  /** The papers of the Astrophotos' own distances, besides data/sky/deep-sky-distances.json. */
  astrophotoDistances?: readonly DistanceSource[];
  className?: string;
}) {
  const currentYear = new Date().getFullYear();
  const credits = distanceCredits([...Object.values(distances), ...astrophotoDistances]);

  return (
    <Popover>
      {/* The panel opens above the whole caption, not only above the button. */}
      <PopoverAnchor asChild>
        <div className={cn("data-label text-[10px] leading-relaxed text-muted-foreground", className)}>
          <p className="text-foreground/80">Concept art of the Milky Way by NASA/JPL-Caltech/R. Hurt.</p>
          <p className="mt-1">
            © {currentYear} xandrei@home Cosmic Portfolio ·{" "}
            <PopoverTrigger className="data-label cursor-pointer underline decoration-hairline underline-offset-2 hover:text-accent focus-visible:text-accent focus-visible:outline-none data-[state=open]:text-accent">
              Sources
            </PopoverTrigger>
          </p>
        </div>
      </PopoverAnchor>
      <PopoverContent
        side="top"
        data-lenis-prevent
        className="max-h-[min(60dvh,28rem)] w-[min(26rem,calc(100vw-1.5rem))] overflow-y-auto text-[11px] tabular-nums leading-relaxed text-muted-foreground"
      >
        <CreditList title="Sky data" credits={SKY_CREDITS} />
        <CreditList title="Deep-sky distances" credits={credits} className="mt-4" />
      </PopoverContent>
    </Popover>
  );
}

function CreditList({
  title,
  credits,
  className,
}: {
  title: string;
  credits: readonly { label: string; href: string }[];
  className?: string;
}) {
  return (
    <section className={className}>
      <h3 className="data-label mb-1.5 text-[10px] text-foreground/80">{title}</h3>
      <ul className="space-y-1">
        {credits.map(({ label, href }) => (
          <li key={href}>
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="underline decoration-hairline underline-offset-2 hover:text-accent focus-visible:text-accent focus-visible:outline-none"
            >
              {label}
              <span className="sr-only"> (opens in a new tab)</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}
