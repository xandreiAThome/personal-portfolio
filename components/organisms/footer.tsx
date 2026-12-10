import distances from "@/data/sky/deep-sky-distances.json";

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

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-hairline bg-background/60 py-10 px-6">
      <div className="max-w-6xl mx-auto flex flex-col items-center gap-3 text-center text-muted-foreground">
        <div className="data-label">© {currentYear} xandrei@home Cosmic Portfolio</div>
        <p className="text-xs leading-relaxed">
          Sky data: <CreditLinks credits={SKY_CREDITS} />. The Milky Way is procedural.
        </p>
        <p className="text-xs leading-relaxed">
          Deep-sky distances: <CreditLinks credits={DISTANCE_CREDITS} />.
        </p>
      </div>
    </footer>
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
        className="underline decoration-hairline underline-offset-2 hover:text-accent"
      >
        {label}
      </a>
    </span>
  ));
}
