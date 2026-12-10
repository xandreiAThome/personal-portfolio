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
    label: "Sun, Moon and planets: Astronomy Engine by Don Cross (MIT)",
    href: "https://github.com/cosinekitty/astronomy",
  },
];

export function Footer() {
  const currentYear = new Date().getFullYear();

  return (
    <footer className="border-t border-border/40 bg-background/30 py-8 px-6">
      <div className="max-w-6xl mx-auto flex flex-col items-center gap-3 text-center">
        <div className="text-sm text-foreground/50 font-light">
          © {currentYear} xandrei@home Cosmic Portfolio.
        </div>
        <p className="text-xs text-foreground/40 font-light">
          Sky data:{" "}
          {SKY_CREDITS.map(({ label, href }, index) => (
            <span key={href}>
              {index > 0 && " · "}
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="underline decoration-foreground/20 underline-offset-2 hover:text-foreground/70"
              >
                {label}
              </a>
            </span>
          ))}
          . The Milky Way is procedural.
        </p>
      </div>
    </footer>
  );
}
