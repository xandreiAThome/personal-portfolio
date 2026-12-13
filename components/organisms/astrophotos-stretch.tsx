"use client";

import { useEffect, useMemo, useState } from "react";
import Image from "next/image";
import { useLenis } from "lenis/react";
import { Maximize2 } from "lucide-react";
import { ActionCue } from "@/features/journey/atoms/action-cue";
import { FrameLabel } from "@/shared/ui/frame";
import { Markdown } from "@/shared/ui/markdown";
import { AstrophotoCard, VIEW_PHOTO_LABEL } from "@/components/molecules/astrophoto-card";
import { SectionHeading } from "@/shared/ui/section-heading";
import { AstrophotoViewer } from "@/components/organisms/astrophoto-viewer";
import { EntryPlate } from "@/features/journey/organisms/entry-plate";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { SectionIntroHold } from "@/features/journey/organisms/section-intro-hold";
import { useIsMobile } from "@/shared/lib/browser-support";
import type { Astrophoto, Section } from "@/lib/content";
import {
  astrophotoContentLayout,
  astrophotosIntroAnchors,
  type ItemAnchors,
} from "@/features/journey/lib/anchors";
import { plateNumber } from "@/features/journey/lib/plate-number";
import { astrophotoReadout, catalogNames, deepSkyReadout } from "@/features/sky/lib/readout";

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
    () => (layout ? astrophotosIntroAnchors(layout) : null),
    [layout],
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
        title: astrophoto.name,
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
                    name={astrophoto.name}
                    readout={astrophotoReadout(astrophoto)}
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
  const { name, bodyName } = astrophoto;
  const readout = deepSkyReadout({ label: bodyName, distance: target.distance });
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
      plateClassName="w-[440px] bg-background/75 p-0 text-left"
      plate={
        <button {...button} className="group block w-full cursor-pointer text-left">
          <FrameLabel className="bg-background/90 text-[10px]">{figure}</FrameLabel>
          {/* The photo runs to the edges of the frame, like a print. */}
          <div className="relative aspect-[3/2] w-full overflow-hidden bg-muted">
            <Image
              src={astrophoto.image}
              alt=""
              fill
              sizes="440px"
              className="object-cover opacity-95 transition-[opacity,scale] duration-500 group-hover:opacity-100 group-focus-visible:opacity-100 motion-safe:group-hover:scale-[1.03] motion-safe:group-focus-visible:scale-[1.03]"
            />
          </div>
          <div className="px-5 pt-3.5 pb-5">
            <p className="data-label flex items-center justify-between gap-3 text-[10px]">
              <span className="text-accent">{readout}</span>
              {astrophoto.date && <span className="text-muted-foreground">{astrophoto.date}</span>}
            </p>
            <ActionCue label={VIEW_PHOTO_LABEL} icon={Maximize2} className="mt-4" />
          </div>
        </button>
      }
      caption={
        <button {...button} className="group block w-full text-left">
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
          <ActionCue label={VIEW_PHOTO_LABEL} icon={Maximize2} block className="mt-3 py-2.5 text-[13px]" />
        </button>
      }
    />
  );
}

/** The label strip of an Astrophoto's frame, such as "Fig. 01 · M42 · NGC 1976". */
function astrophotoFigure(index: number, { target }: Astrophoto) {
  return [plateNumber("Fig.", index), ...catalogNames(target)].join(" · ");
}
