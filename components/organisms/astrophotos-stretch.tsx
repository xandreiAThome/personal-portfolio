"use client";

import type React from "react";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import Image from "next/image";
import { useLenis } from "lenis/react";
import { FrameCorners, FrameLabel } from "@/components/atoms/frame";
import { Markdown } from "@/components/atoms/markdown";
import { AstrophotoCard } from "@/components/molecules/astrophoto-card";
import { SectionHeading } from "@/components/molecules/section-heading";
import { AstrophotoViewer } from "@/components/organisms/astrophoto-viewer";
import { useJourney } from "@/components/organisms/journey-provider";
import { Plate, usePlateStage } from "@/components/organisms/scene/plate-stage";
import { useIsMobile } from "@/lib/browser-support";
import type { Astrophoto, Section } from "@/lib/content";
import { astrophotoContentLayout, type AstrophotoAnchors } from "@/lib/journey/anchors";
import { astrophotoPlateState } from "@/lib/journey/plate";
import { astrophotoStopId } from "@/lib/journey/step-scroll";
import { sampleTimeline } from "@/lib/journey/timeline";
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
 * - Live scene: one Hold per Astrophoto, in `order`. The camera looks from
 *   Earth and turns to each object. On wide screens each photograph hangs on
 *   a framed Plate over its glowing object, in the object's true direction;
 *   on phones (`< 768px`) the details show in the fixed bottom caption area,
 *   joined to the object by a leader line. The 3D object names live in the
 *   scene (`AstrophotoHeadings` in journey-scene.tsx); the same names stay
 *   here as visually hidden headings, in reading order.
 * - Static fallback (no WebGL or accessible mode): the Astrophotos stacked in
 *   reading order over the static image.
 *
 * A click on an Astrophoto opens the full-size image in the zoom viewer.
 */
export function AstrophotosStretch({ section, astrophotos }: AstrophotosStretchProps) {
  const { sceneMode, sceneReady, timeline, layout, anchoredEnd } = useJourney();
  const lenis = useLenis();
  const isMobile = useIsMobile();
  const [open, setOpen] = useState<Astrophoto | null>(null);

  const anchors = useMemo(
    () =>
      layout
        ? astrophotoContentLayout(
            layout,
            astrophotos.map(({ target }) => ({
              ra: target.ra,
              dec: target.dec,
              distance: target.distance?.lightYears,
            })),
          )
        : null,
    [layout, astrophotos],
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
            <SectionHeading eyebrow="Deep sky" heading={section.heading} className="mb-8" />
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

  // The Flight out to the deep sky starts where the last Project Hold ends.
  const lastProjectEnd = timeline.flightBetween("projects", "astrophotos")!.start;
  const firstHold = timeline.holdOf("astrophotos", 0)!;

  return (
    <div
      className="relative pointer-events-none"
      // From the last Project Hold to the last Astrophoto Hold, plus one screen so Contact scrolls in.
      style={{ height: `${(anchoredEnd + 1 - lastProjectEnd) * 100}dvh` }}
    >
      <section
        id="astrophotos"
        aria-labelledby="astrophotos-heading"
        className="pointer-events-none absolute inset-x-0"
        style={{
          top: `${(firstHold.start - lastProjectEnd) * 100}dvh`,
          height: `${(anchoredEnd - firstHold.start) * 100}dvh`,
        }}
      >
        <h2 id="astrophotos-heading" className="sr-only">
          {section.heading}
        </h2>
        <Markdown html={section.body} className="sr-only" />
        <ol>
          {astrophotos.map((astrophoto, index) => (
            <AstrophotoStop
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

interface AstrophotoStopProps {
  astrophoto: Astrophoto;
  index: number;
  /** The Astrophoto's 3D anchors, or `null` before the live scene is ready. */
  anchors: AstrophotoAnchors | null;
  isMobile: boolean;
  onOpen: () => void;
}

/** One Astrophoto at its object: a framed Plate on wide screens, the bottom caption on phones. */
function AstrophotoStop({ astrophoto, index, anchors, isMobile, onOpen }: AstrophotoStopProps) {
  const { timeline, frame, sceneMode, flyToStop } = useJourney();
  const stage = usePlateStage();
  const captionRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const titleId = `astrophoto-title-${astrophoto.slug}`;
  const { target } = astrophoto;
  const name = target.commonName ?? target.label;

  const getState = () => {
    if (sceneMode !== "live") return { opacity: 0, faceWeight: 0 };
    return astrophotoPlateState(sampleTimeline(timeline, frame.current.scrollScreens), index);
  };
  const latestState = useRef(getState);
  useLayoutEffect(() => {
    latestState.current = getState;
  });

  // Phones: the bottom caption fades with the Plate state, and a leader line joins it to the object.
  useEffect(() => {
    if (!isMobile || !anchors) return;
    let raf = 0;
    const tick = () => {
      const el = captionRef.current;
      if (el) {
        const { opacity } = latestState.current();
        el.style.opacity = opacity.toFixed(3);
        el.style.pointerEvents = opacity > 0.25 ? "auto" : "none";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [isMobile, anchors]);

  useEffect(() => {
    if (!isMobile || !anchors || !stage || !lineRef.current || !dotRef.current) return;
    const id = `mobile-astrophoto-${astrophoto.slug}`;
    return stage.registerLeader(id, lineRef.current, dotRef.current, {
      id,
      anchor: anchors.mobileLeaderAnchor,
      getOpacity: () => latestState.current().opacity,
      getOrigin: (size) => {
        const rect = captionRef.current?.getBoundingClientRect();
        return { x: size.width / 2, y: rect ? rect.top : size.height - 220 };
      },
    });
  }, [isMobile, anchors, stage, astrophoto.slug]);

  // A keyboard visitor who tabs to an Astrophoto turns the camera to its object, so the Plate is in view.
  const handleFocus = (event: React.FocusEvent<HTMLButtonElement>) => {
    if (sceneMode === "live" && event.currentTarget.matches(":focus-visible")) {
      flyToStop(astrophotoStopId(index));
    }
  };

  const figure = astrophotoFigure(index, astrophoto);
  const readout = deepSkyReadout(target);
  const details = [astrophoto.date, astrophoto.location, astrophoto.equipment, astrophoto.exposure].filter(
    (detail): detail is string => detail !== undefined,
  );

  return (
    <li>
      <h3 id={titleId} className="sr-only">
        {name}
      </h3>
      {!isMobile ? (
        <Plate
          id={`astrophoto-plate-${astrophoto.slug}`}
          projection={
            anchors
              ? {
                  anchor: anchors.plateAnchor,
                  restQuaternion: anchors.plateRestQuaternion,
                  holdDistance: anchors.plateHoldDistance,
                }
              : null
          }
          backing="framed"
          className="w-[440px] px-4 py-4 text-left"
          getState={() => latestState.current()}
        >
          <button
            type="button"
            aria-haspopup="dialog"
            aria-labelledby={titleId}
            onClick={onOpen}
            onFocus={handleFocus}
            className="group block w-full cursor-pointer text-left focus-visible:outline-none"
          >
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
        </Plate>
      ) : (
        <div
          ref={captionRef}
          data-lenis-prevent
          className="pointer-events-none fixed inset-x-3 bottom-3 z-30 max-h-[42dvh] overflow-y-auto border border-hairline bg-background/70 px-3.5 py-3 opacity-0 backdrop-blur-[2px]"
        >
          <FrameCorners />
          <button
            type="button"
            aria-haspopup="dialog"
            aria-labelledby={titleId}
            onClick={onOpen}
            className="block w-full text-left focus-visible:outline-none"
          >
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
        </div>
      )}
      {isMobile && anchors && (
        <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 h-full w-full overflow-visible">
          <line
            ref={lineRef}
            stroke="var(--tick)"
            strokeWidth="1"
            strokeOpacity="0.65"
            style={{ opacity: 0 }}
          />
          <circle ref={dotRef} r="2.5" fill="var(--accent)" style={{ opacity: 0 }} />
        </svg>
      )}
    </li>
  );
}

/** The label strip of an Astrophoto's frame, such as "Fig. 01 · M42 · NGC 1976". */
function astrophotoFigure(index: number, { target }: Astrophoto) {
  return [plateNumber("Fig.", index), ...catalogNames(target)].join(" · ");
}
