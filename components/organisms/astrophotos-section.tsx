"use client";

import { useEffect, useRef, useState } from "react";
import { motion } from "motion/react";
import { useLenis } from "lenis/react";
import { Markdown } from "@/components/atoms/markdown";
import { AstrophotoCard } from "@/components/molecules/astrophoto-card";
import { SectionHeading } from "@/components/molecules/section-heading";
import { AstrophotoViewer } from "@/components/organisms/astrophoto-viewer";
import { useJourney } from "@/components/organisms/journey-provider";
import type { Astrophoto, Section } from "@/lib/content";
import { REVEAL_TRANSITION } from "@/lib/motion";
import { deepSkyReadout } from "@/lib/sky/readout";

interface AstrophotosSectionProps {
  section: Section<"astrophotos">;
  /** At least one, in `order`. With none, the page leaves the Section out. */
  astrophotos: Astrophoto[];
}

/**
 * The owner's Astrophotos, one under the other in `order`. The camera turns
 * toward the object of the Astrophoto in the middle of the screen, so the
 * Journey visits the objects in order as the visitor scrolls.
 */
export function AstrophotosSection({ section, astrophotos }: AstrophotosSectionProps) {
  const { activeAstrophoto, setActiveAstrophoto } = useJourney();
  const [open, setOpen] = useState<Astrophoto | null>(null);
  const cards = useRef<(HTMLDivElement | null)[]>([]);
  const lenis = useLenis();

  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) {
            setActiveAstrophoto(cards.current.indexOf(entry.target as HTMLDivElement));
          }
        }
      },
      // A card is active when it crosses the middle of the screen.
      { rootMargin: "-50% 0px -50% 0px" },
    );
    for (const card of cards.current) if (card) observer.observe(card);
    return () => observer.disconnect();
  }, [astrophotos, setActiveAstrophoto]);

  // Hold the page still while the viewer is open.
  useEffect(() => {
    if (!lenis || !open) return;
    lenis.stop();
    return () => lenis.start();
  }, [lenis, open]);

  return (
    <section id="astrophotos" className="relative py-40 px-6">
      <div className="max-w-7xl mx-auto">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={REVEAL_TRANSITION}
          className="mb-24 text-center max-w-3xl mx-auto"
        >
          <SectionHeading eyebrow="Deep sky" heading={section.heading} className="mb-8" />
          <Markdown
            html={section.body}
            className="text-muted-foreground text-xl md:text-2xl leading-relaxed"
          />
        </motion.div>

        {/* On a wide screen the cards are on the left, and the camera shows each object on the right. */}
        <div className="flex flex-col gap-[30vh] max-w-3xl mx-auto lg:mx-0 lg:w-1/2">
          {astrophotos.map((astrophoto, index) => (
            <motion.div
              key={astrophoto.slug}
              ref={(element) => {
                cards.current[index] = element;
              }}
              initial={{ opacity: 0, y: 20 }}
              whileInView={{ opacity: 1, y: 0 }}
              viewport={{ once: true, margin: "-100px" }}
              transition={REVEAL_TRANSITION}
            >
              <AstrophotoCard
                figure={astrophotoFigure(index, astrophoto)}
                label={astrophoto.target.label}
                commonName={astrophoto.target.commonName}
                readout={deepSkyReadout(
                  astrophoto.target.label,
                  astrophoto.target.distance?.lightYears,
                )}
                image={astrophoto.image}
                date={astrophoto.date}
                active={index === activeAstrophoto}
                onOpen={() => setOpen(astrophoto)}
              />
            </motion.div>
          ))}
        </div>
      </div>
      <AstrophotoViewer astrophoto={open} onClose={() => setOpen(null)} />
    </section>
  );
}

/** The label strip of an Astrophoto's frame, such as "Fig. 01 · M42 · NGC 1976". */
function astrophotoFigure(index: number, { target }: Astrophoto) {
  const names = target.label === target.name ? target.label : `${target.label} · ${target.name}`;
  return `Fig. ${String(index + 1).padStart(2, "0")} · ${names}`;
}
