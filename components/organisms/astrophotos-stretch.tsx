"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useLenis } from "lenis/react";
import { FrameLabel } from "@/components/atoms/frame";
import { Markdown } from "@/components/atoms/markdown";
import { AstrophotoCard } from "@/components/molecules/astrophoto-card";
import { SectionHeading } from "@/components/molecules/section-heading";
import { AstrophotoViewer } from "@/components/organisms/astrophoto-viewer";
import { EntryPlate } from "@/components/organisms/entry-plate";
import { useJourney } from "@/components/organisms/journey-provider";
import { SectionIntroHold } from "@/components/organisms/section-intro-hold";
import { useIsMobile } from "@/lib/browser-support";
import type { Astrophoto, Section } from "@/lib/content";
import {
  astrophotoContentLayout,
  astrophotosIntroAnchors,
  type ItemAnchors,
} from "@/lib/journey/anchors";
import { plateNumber } from "@/lib/plate-number";
import { catalogNames, deepSkyReadout } from "@/lib/sky/readout";

interface AstrophotosStretchProps {
  section: Section<"astrophotos">;
  /** At least one, in `order`. With none, the page leaves the Astrophotos out. */
  astrophotos: Astrophoto[];
}

/**
 * The owner's Astrophotos, hung in the sky.
 *
 * - Live scene: a single vertical Intro Hold aimed toward the average direction
 *   of the deep-sky targets, with a framed Intro Plate (copy, Explore CTA, and
 *   clickable index with linked 3D sky hover). Entering an Astrophoto flies
 *   cross-axis out to that object in its true direction from Earth.
 * - Static fallback (no WebGL or accessible mode): the Astrophotos stacked in
 *   reading order over the static image.
 *
 * A click on an Astrophoto opens the full-size image in the zoom viewer.
 */
export function AstrophotosStretch({ section, astrophotos }: AstrophotosStretchProps) {
  const { sceneMode, sceneReady, timeline, layout, enterEntry } = useJourney();
  const lenis = useLenis();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState<Astrophoto | null>(null);

  const targetPositions = useMemo(
    () =>
      astrophotos.map(({ target }) => ({
        ra: target.ra,
        dec: target.dec,
        distance: target.distance?.lightYears,
      })),
    [astrophotos],
  );

  const introAnchor = useMemo(
    () => (layout ? astrophotosIntroAnchors(layout, targetPositions) : null),
    [layout, targetPositions],
  );
  const anchors = useMemo(
    () => (layout ? astrophotoContentLayout(layout, targetPositions) : null),
    [layout, targetPositions],
  );
  const indexItems = useMemo(
    () =>
      astrophotos.map((astrophoto, index) => ({
        key: astrophoto.slug,
        number: String(index + 1).padStart(2, "0"),
        title: astrophoto.target.commonName ?? astrophoto.target.label,
        meta: astrophoto.target.label,
      })),
    [astrophotos],
  );

  // Hold the page still while the viewer is open.
  useEffect(() => {
    if (!lenis || !open) return;
    lenis.stop();
    return () => lenis.start();
  }, [lenis, open]);

  const viewer = <AstrophotoViewer astrophoto={open} onClose={() => setOpen(null)} />;

  if (sceneMode === "static") {
    return (
      <div className="relative z-[25] pointer-events-auto">
        <section id="astrophotos" className="relative px-6 py-32">
          <div className="mx-auto max-w-3xl">
            <SectionHeading eyebrow={section.eyebrow} heading={section.heading} className="mb-8" />
            <Markdown
              html={section.body}
              className="mx-auto mb-16 max-w-2xl text-center text-lg leading-relaxed text-muted-foreground md:text-xl"
            />
            <ol className="flex flex-col gap-10">
              {astrophotos.map((astrophoto, index) => (
                <li key={astrophoto.slug}>
                  <AstrophotoCard
                    figure={astrophotoFigure(index, astrophoto)}
                    label={astrophoto.target.label}
                    commonName={astrophoto.target.commonName}
                    readout={deepSkyReadout(astrophoto.target)}
                    image={astrophoto.image}
                    date={astrophoto.date}
                    onOpen={() => setOpen(astrophoto)}
                  />
                </li>
              ))}
            </ol>
          </div>
          {viewer}
        </section>
      </div>
    );
  }

  // The Flight out to the deep sky starts where the Projects Intro Hold ends.
  const projectsEnd = timeline.flightBetween("projects", "astrophotos")!.start;
  const astrophotosHold = timeline.holdOf("astrophotos")!;
  // On through the Flight out of the galaxy, where `ContactStretch` takes over.
  const contactStart = timeline.holdOf("contact")!.start;

  return (
    <div
      className="relative pointer-events-none"
      style={{ height: `${(contactStart - projectsEnd) * 100}dvh` }}
    >
      <section
        id="astrophotos"
        aria-labelledby="astrophotos-heading"
        className="pointer-events-none absolute inset-x-0"
        style={{
          top: `${(astrophotosHold.start - projectsEnd) * 100}dvh`,
          height: `${(astrophotosHold.end - astrophotosHold.start) * 100}dvh`,
        }}
      >
        <h2 id="astrophotos-heading" className="sr-only">
          {section.heading}
        </h2>
        <SectionIntroHold
          waypoint="astrophotos"
          eyebrow={section.eyebrow}
          countLabel={`${String(astrophotos.length).padStart(2, "0")} ${astrophotos.length === 1 ? "Astrophoto" : "Astrophotos"}`}
          body={section.body}
          ctaLabel={section.exploreLabel}
          items={indexItems}
          anchors={sceneReady ? introAnchor : null}
          isMobile={isMobile}
          onEnter={(index) => enterEntry({ section: "astrophotos", index })}
        />
        <ol>
          {astrophotos.map((astrophoto, index) => (
            <AstrophotoHold
              key={astrophoto.slug}
              astrophoto={astrophoto}
              index={index}
              anchors={sceneReady && anchors ? anchors[index] : null}
              isMobile={isMobile}
              onOpen={() => setOpen(astrophoto)}
            />
          ))}
        </ol>
      </section>
      {viewer}
    </div>
  );
}

interface AstrophotoHoldProps {
  astrophoto: Astrophoto;
  index: number;
  /** The Astrophoto's 3D anchors, or `null` before the live scene is ready. */
  anchors: ItemAnchors | null;
  isMobile: boolean;
  onOpen: () => void;
}

/** One Astrophoto at its object: a framed Plate on wide screens, the bottom caption on phones. */
function AstrophotoHold({ astrophoto, index, anchors, isMobile, onOpen }: AstrophotoHoldProps) {
  const titleId = `astrophoto-title-${astrophoto.slug}`;
  const { target } = astrophoto;
  const figure = astrophotoFigure(index, astrophoto);
  const name = target.commonName ?? target.label;
  const readout = deepSkyReadout({ label: name, distance: target.distance });
  const details = [astrophoto.date, astrophoto.location, astrophoto.equipment, astrophoto.exposure].filter(
    (detail): detail is string => detail !== undefined,
  );
  const button = {
    type: "button" as const,
    "aria-haspopup": "dialog" as const,
    "aria-labelledby": titleId,
    onClick: onOpen,
  };

  return (
    <EntryPlate
      waypoint="astrophotos"
      index={index}
      id={`astrophoto-${astrophoto.slug}`}
      title={name}
      titleId={titleId}
      anchors={anchors}
      isMobile={isMobile}
      plateClassName="w-[440px] px-4 py-4 text-left"
      plate={
        <button {...button} className="group block w-full cursor-pointer text-left focus-visible:outline-none">
          <FrameLabel className="bg-background/90 text-[10px]">{figure}</FrameLabel>
          <div className="relative aspect-[3/2] w-full overflow-hidden bg-muted">
            <Image
              src={astrophoto.image}
              alt=""
              fill
              sizes="440px"
              className="object-cover opacity-95 transition-opacity duration-500 group-hover:opacity-100"
            />
          </div>
          <p className="data-label mt-3 flex items-center justify-between gap-3 text-[10px]">
            <span className="text-accent">{readout}</span>
            {astrophoto.date && <span className="text-muted-foreground">{astrophoto.date}</span>}
          </p>
          <p className="data-label mt-3 flex items-center gap-2 text-[10px] text-accent transition-colors group-hover:text-foreground group-focus-visible:text-foreground">
            <span className="inline-block h-px w-5 bg-accent" aria-hidden="true" />
            View full image
          </p>
        </button>
      }
      caption={
        <button {...button} className="block w-full text-left focus-visible:outline-none">
          <p className="data-label mb-2 text-[10px] text-muted-foreground">{figure}</p>
          <div className="flex gap-3">
            <div className="relative h-16 w-24 shrink-0 overflow-hidden bg-muted">
              <Image src={astrophoto.image} alt="" fill sizes="96px" className="object-cover" />
            </div>
            <div className="min-w-0 space-y-1">
              <p className="data-label text-[10px] text-accent">{readout}</p>
              {details.map((detail) => (
                <p key={detail} className="text-[12px] leading-snug text-foreground/85">
                  {detail}
                </p>
              ))}
            </div>
          </div>
          <p className="data-label mt-2.5 text-[10px] text-accent">View full image</p>
        </button>
      }
    />
  );
}

/** The label strip of an Astrophoto's frame, such as "Fig. 01 · M42 · NGC 1976". */
function astrophotoFigure(index: number, { target }: Astrophoto) {
  return [plateNumber("Fig.", index), ...catalogNames(target)].join(" · ");
}
