"use client";

import { useLayoutEffect, useMemo, useRef } from "react";
import { FrameCorners } from "@/shared/ui/frame";
import { Markdown } from "@/shared/ui/markdown";
import { ContactForm } from "@/components/molecules/contact-form";
import { CreditsCaption, type DistanceSource } from "@/components/molecules/credits-caption";
import { SectionHeading } from "@/shared/ui/section-heading";
import { SocialLinks } from "@/components/molecules/social-links";
import { useJourney } from "@/features/journey/organisms/journey-provider";
import { JOURNEY_STOP_ATTRIBUTE } from "@/features/journey/lib/plate-focus";
import { Plate, type PlateProjection } from "@/features/journey/scene/plate-stage";
import { CaptionBox, CaptionLeaderLine, usePhoneCaption } from "@/features/journey/organisms/phone-caption";
import { useIsMobile } from "@/shared/lib/browser-support";
import type { Section } from "@/lib/content";
import { CONTACT_CARD_CONTENT_MAX_HEIGHT_CSS, contactAnchors, type PlateAnchor } from "@/features/journey/lib/anchors";
import { contactPlateState } from "@/features/journey/lib/plate";
import { sampleTimeline } from "@/features/journey/lib/timeline";
import type { Vec3 } from "@/features/sky/lib/vector";

interface ContactStretchProps {
  contact: Section<"contact">;
  /** The papers of the Astrophotos' own distances, for the credits. */
  astrophotoDistances: readonly DistanceSource[];
}

/**
 * Contact and the footer at the end of the Journey, at the Milky Way.
 *
 * - Live scene: the Contact Hold, the last span of the timeline. The 3D
 *   heading is in the scene on wide screens (see `ContactHeading` in
 *   journey-scene.tsx) and at the top of the bottom caption on phones. On
 *   wide screens the Section intro, the contact form and the social links sit
 *   on one framed card that hangs under the heading, beside the "you are here"
 *   marker, and the data credits and the copyright are a small mono caption under the
 *   galaxy. On phones all of it shows in the bottom caption area, joined to
 *   the Sun by a leader line.
 * - Static fallback (no WebGL or accessible mode): Contact and the footer
 *   stacked in reading order over the static image.
 *
 * The form renders once, in only one of these places, so its Turnstile
 * widget and its ids stay unique. The Plates and the caption stay readable
 * to screen readers before the live scene is ready: no other copy of the
 * content exists.
 */
export function ContactStretch({ contact, astrophotoDistances }: ContactStretchProps) {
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
          <CreditsCaption
            astrophotoDistances={astrophotoDistances}
            className="mx-auto max-w-5xl border-t border-hairline pt-6"
          />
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
      // Only the Contact Hold: the page is `totalScreens` screens tall, so the
      // last scroll position is the start of the Contact Hold, the Contact stop.
      // There is no free scroll below Contact for step-scroll to hand back.
      style={{ height: `${contactHold.length * 100}dvh` }}
    >
      <section
        id="contact"
        aria-labelledby="contact-heading"
        className="pointer-events-none absolute inset-x-0 top-0"
        style={{ height: `${contactHold.length * 100}dvh` }}
      >
        {/* On a phone the heading shows at the top of the caption, not in the scene. */}
        {!isMobile && (
          <h2 id="contact-heading" className="sr-only">
            {contact.heading}
          </h2>
        )}
        {isMobile ? (
          <ContactCaption
            contact={contact}
            astrophotoDistances={astrophotoDistances}
            leaderAnchor={live ? anchors.leaderAnchor : null}
            getOpacity={() => latestState.current().opacity}
          />
        ) : (
          <Plate
            id="contact-card-plate"
            projection={projection(anchors?.card)}
            align="top"
            backing="framed"
            stop="contact"
            leader={anchors ? { anchor: anchors.leaderAnchor } : undefined}
            className="w-[420px] text-left"
            getState={() => latestState.current()}
          >
            {/* On a short screen the card stops above the credits caption and scrolls inside itself. */}
            <div
              data-lenis-prevent
              className="-mr-3 overflow-y-auto pr-3"
              style={{ maxHeight: CONTACT_CARD_CONTENT_MAX_HEIGHT_CSS }}
            >
              <Markdown html={contact.body} className="mb-5 text-sm leading-relaxed text-foreground/90" />
              <ContactForm messageRows={3} />
              <SocialLinks
                links={contact.socialLinks}
                variant="row"
                className="mt-5 border-t border-hairline pt-3"
              />
            </div>
          </Plate>
        )}
      </section>
      {!isMobile && (
        <footer>
          <Plate
            id="credits-plate"
            projection={projection(anchors?.credits)}
            backing="glow"
            stop="contact"
            className="w-[520px] text-center"
            getState={() => latestState.current()}
          >
            <CreditsCaption astrophotoDistances={astrophotoDistances} />
          </Plate>
        </footer>
      )}
    </div>
  );
}

interface ContactCaptionProps {
  contact: Section<"contact">;
  astrophotoDistances: readonly DistanceSource[];
  /** The Sun, where the leader line points, or `null` before the live scene is ready. */
  leaderAnchor: Vec3 | null;
  getOpacity: () => number;
}

/**
 * Phones: the bottom caption area with the heading, the Section intro, the contact form,
 * the social links and the credits, joined to the "you are here" marker by a
 * leader line. All of it fits on a phone screen. On a very short screen it
 * scrolls inside itself, so the form never blocks the scene.
 */
function ContactCaption({ contact, astrophotoDistances, leaderAnchor, getOpacity }: ContactCaptionProps) {
  // The caption fades with the Contact Plate state. Its leader line leaves near the
  // caption's left end, so the line runs up to the Sun clear of the 3D heading.
  const { captionRef, lineRef, dotRef } = usePhoneCaption({
    id: "contact",
    anchor: leaderAnchor,
    getOpacity,
    leaderFrom: "left",
  });

  return (
    <>
      <CaptionBox
        ref={captionRef}
        {...{ [JOURNEY_STOP_ATTRIBUTE]: "contact" }}
        className="bottom-3 max-h-[70dvh] bg-background/80"
      >
        <h2 id="contact-heading" className="mb-1 font-display text-2xl leading-tight text-foreground">
          {contact.heading}
        </h2>
        <Markdown html={contact.body} className="mb-2.5 text-[13px] leading-snug text-foreground/90" />
        <ContactForm compact messageRows={2} />
        <SocialLinks
          links={contact.socialLinks}
          variant="row"
          className="mt-3 border-t border-hairline pt-1.5"
        />
        <footer className="mt-2.5 border-t border-hairline pt-2.5">
          <CreditsCaption astrophotoDistances={astrophotoDistances} />
        </footer>
      </CaptionBox>
      {leaderAnchor && <CaptionLeaderLine lineRef={lineRef} dotRef={dotRef} />}
    </>
  );
}
