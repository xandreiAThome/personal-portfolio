"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import { FrameCorners } from "@/components/atoms/frame";
import { Markdown } from "@/components/atoms/markdown";
import { ContactForm } from "@/components/molecules/contact-form";
import { CreditsCaption } from "@/components/molecules/credits-caption";
import { SectionHeading } from "@/components/molecules/section-heading";
import { SocialLinks } from "@/components/molecules/social-links";
import { useJourney } from "@/components/organisms/journey-provider";
import { JOURNEY_STOP_ATTRIBUTE } from "@/lib/journey/plate-focus";
import { Plate, usePlateStage, type PlateProjection } from "@/components/organisms/scene/plate-stage";
import { useIsMobile } from "@/lib/browser-support";
import type { Section } from "@/lib/content";
import { contactAnchors, type PlateAnchor } from "@/lib/journey/anchors";
import { contactPlateState } from "@/lib/journey/plate";
import { sampleTimeline } from "@/lib/journey/timeline";
import type { Vec3 } from "@/lib/sky/vector";

interface ContactStretchProps {
  contact: Section<"contact">;
}

/**
 * Contact and the footer at the end of the Journey, at the Milky Way.
 *
 * - Live scene: the Contact Hold, the last span of the timeline. The 3D
 *   heading is in the scene (see `ContactHeading` in journey-scene.tsx). On
 *   wide screens the Section intro and the contact form sit on a framed Plate
 *   and the social links on a glow Plate, beside the "you are here" marker,
 *   and the data credits and the copyright are a small mono caption under the
 *   galaxy. On phones all of it shows in the bottom caption area, joined to
 *   the Sun by a leader line.
 * - Static fallback (no WebGL or accessible mode): Contact and the footer
 *   stacked in reading order over the static image.
 *
 * The form renders once, in only one of these places, so its Turnstile
 * widget and its ids stay unique.
 */
export function ContactStretch({ contact }: ContactStretchProps) {
  const { sceneMode, sceneReady, timeline, layout, frame } = useJourney();
  const isMobile = useIsMobile();
  const anchors = useMemo(() => (layout ? contactAnchors(layout) : null), [layout]);

  const getState = () => {
    if (sceneMode !== "live") return { opacity: 0, faceWeight: 0 };
    return contactPlateState(sampleTimeline(timeline, frame.current.scrollScreens));
  };
  const latestState = useRef(getState);
  useLayoutEffect(() => {
    latestState.current = getState;
  });

  if (sceneMode === "static") {
    return (
      <div className="relative z-[25] pointer-events-auto">
        <section id="contact" className="relative px-6 py-32">
          <div className="mx-auto max-w-5xl">
            <SectionHeading eyebrow="Engagement" heading={contact.heading} align="left" className="mb-6" />
            <Markdown
              html={contact.body}
              className="mb-16 max-w-2xl text-lg leading-relaxed text-muted-foreground md:text-xl"
            />
            <div className="grid gap-12 md:grid-cols-[1.5fr_1fr] md:gap-20">
              <div className="relative border border-hairline bg-card p-6 backdrop-blur-sm sm:p-8">
                <FrameCorners />
                <ContactForm />
              </div>
              <SocialLinks links={contact.socialLinks} />
            </div>
          </div>
        </section>
        <footer className="px-6 pb-12">
          <CreditsCaption className="mx-auto max-w-5xl border-t border-hairline pt-6" />
        </footer>
      </div>
    );
  }

  const contactHold = timeline.holdOf("contact")!;
  const live = sceneReady && anchors !== null;
  const projection = (plate: PlateAnchor | undefined): PlateProjection | null =>
    live && plate ? plate : null;

  return (
    <div
      className="relative pointer-events-none"
      // The Contact Hold, plus one screen: the page is `totalScreens + 1` screens tall.
      style={{ height: `${(contactHold.length + 1) * 100}dvh` }}
    >
      <section
        id="contact"
        aria-labelledby="contact-heading"
        className="pointer-events-none absolute inset-x-0 top-0"
        style={{ height: `${contactHold.length * 100}dvh` }}
      >
        <h2 id="contact-heading" className="sr-only">
          {contact.heading}
        </h2>
        {isMobile ? (
          <ContactCaption
            contact={contact}
            active={live}
            leaderAnchor={live ? anchors.mobileLeaderAnchor : null}
            getOpacity={() => latestState.current().opacity}
          />
        ) : (
          <>
            <Plate
              id="contact-form-plate"
              projection={projection(anchors?.form)}
              backing="framed"
              stop="contact"
              ariaHidden={!live}
              inert={!live}
              className="w-[420px] text-left"
              getState={() => latestState.current()}
            >
              <p className="data-label mb-3 text-[10px] text-muted-foreground">Engagement</p>
              <Markdown html={contact.body} className="mb-5 text-sm leading-relaxed text-foreground/90" />
              <ContactForm messageRows={4} />
            </Plate>
            <Plate
              id="contact-links-plate"
              projection={projection(anchors?.links)}
              backing="glow"
              stop="contact"
              ariaHidden={!live}
              inert={!live}
              className="w-[420px] text-left"
              getState={() => latestState.current()}
            >
              <SocialLinks links={contact.socialLinks} variant="row" />
            </Plate>
          </>
        )}
      </section>
      {!isMobile && (
        <footer>
          <Plate
            id="credits-plate"
            projection={projection(anchors?.credits)}
            backing="glow"
            stop="contact"
            ariaHidden={!live}
            inert={!live}
            className="w-[520px] text-center"
            getState={() => latestState.current()}
          >
            <CreditsCaption />
          </Plate>
        </footer>
      )}
    </div>
  );
}

interface ContactCaptionProps {
  contact: Section<"contact">;
  active: boolean;
  /** The Sun, where the leader line points, or `null` before the live scene is ready. */
  leaderAnchor: Vec3 | null;
  getOpacity: () => number;
}

/**
 * Phones: the bottom caption area with the Section intro, the contact form,
 * the social links and the credits, joined to the "you are here" marker by a
 * leader line. It scrolls inside itself, so a long form never blocks the scene.
 */
function ContactCaption({ contact, active, leaderAnchor, getOpacity }: ContactCaptionProps) {
  const stage = usePlateStage();
  const captionRef = useRef<HTMLDivElement>(null);
  const lineRef = useRef<SVGLineElement>(null);
  const dotRef = useRef<SVGCircleElement>(null);
  const latestOpacity = useRef(getOpacity);
  useLayoutEffect(() => {
    latestOpacity.current = getOpacity;
  });

  // The caption fades with the Contact Plate state.
  useEffect(() => {
    if (!leaderAnchor) return;
    let raf = 0;
    const tick = () => {
      const el = captionRef.current;
      if (el) {
        const opacity = latestOpacity.current();
        el.style.opacity = opacity.toFixed(3);
        el.style.pointerEvents = opacity > 0.25 ? "auto" : "none";
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [leaderAnchor]);

  // A leader line joins the caption to the Sun.
  useEffect(() => {
    if (!leaderAnchor || !stage || !lineRef.current || !dotRef.current) return;
    const leaderId = "mobile-contact";
    return stage.registerLeader(leaderId, lineRef.current, dotRef.current, {
      id: leaderId,
      anchor: leaderAnchor,
      getOpacity: () => latestOpacity.current(),
      getOrigin: (size) => {
        const rect = captionRef.current?.getBoundingClientRect();
        // From the caption's left edge, so the line runs up to the Sun clear of the 3D heading.
        return rect ? { x: rect.left + 40, y: rect.top } : { x: 52, y: size.height - 260 };
      },
    });
  }, [leaderAnchor, stage]);

  return (
    <>
      <div
        ref={captionRef}
        data-lenis-prevent
        {...{ [JOURNEY_STOP_ATTRIBUTE]: "contact" }}
        aria-hidden={!active || undefined}
        inert={!active || undefined}
        className="pointer-events-none fixed inset-x-3 bottom-3 z-30 max-h-[44dvh] overflow-y-auto border border-hairline bg-background/80 px-3.5 py-3 opacity-0 backdrop-blur-[2px]"
      >
        <FrameCorners />
        <Markdown html={contact.body} className="mb-3 text-[13px] leading-relaxed text-foreground/90" />
        <ContactForm compact messageRows={3} />
        <SocialLinks links={contact.socialLinks} variant="compact" className="mt-5" />
        <footer className="mt-4 border-t border-hairline pt-3">
          <CreditsCaption />
        </footer>
      </div>
      {leaderAnchor && (
        <svg aria-hidden="true" className="pointer-events-none fixed inset-0 z-20 h-full w-full overflow-visible">
          <line ref={lineRef} stroke="var(--tick)" strokeWidth="1" strokeOpacity="0.65" style={{ opacity: 0 }} />
          <circle ref={dotRef} r="2.5" fill="var(--accent)" style={{ opacity: 0 }} />
        </svg>
      )}
    </>
  );
}
