"use client";

import type React from "react";
import { CiLinkedin } from "react-icons/ci";
import { motion } from "motion/react";
import { REVEAL_TRANSITION } from "@/lib/motion";
import { FrameCorners } from "@/components/atoms/frame";
import { SectionHeading } from "@/components/molecules/section-heading";
import { Markdown } from "@/components/atoms/markdown";
import { useState, useEffect, useRef, useSyncExternalStore } from "react";
import { FaGithub } from "react-icons/fa";
import { MdOutlineEmail } from "react-icons/md";
import type { Section } from "@/lib/content";
import type { SocialIcon } from "@/lib/content/social-icons";

type TurnstileAPI = {
  render: (container: HTMLElement, options: { sitekey: string }) => string;
  getResponse: (widgetId: string) => string;
  reset: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileAPI;
  }
}

const iconMap: Record<SocialIcon, React.ReactNode> = {
  FaGithub: <FaGithub />,
  CiLinkedin: <CiLinkedin />,
  MdOutlineEmail: <MdOutlineEmail />,
};

function subscribeToClock(onTick: () => void) {
  const timer = setInterval(onTick, 1000);
  return () => clearInterval(timer);
}

const getClockSeconds = () => Math.floor(Date.now() / 1000);
const getServerClockSeconds = () => null;

function formatManilaTime(seconds: number) {
  return new Date(seconds * 1000).toLocaleString("en-US", {
    hour: "numeric",
    minute: "2-digit",
    second: "2-digit",
    hour12: true,
    timeZone: "Asia/Manila",
  });
}

interface ContactSectionProps {
  contact: Section<"contact">;
}

export function ContactSection({ contact }: ContactSectionProps) {
  const [formState, setFormState] = useState({
    name: "",
    email: "",
    message: "",
    website: "", // honeypot
  });

  // null on the server and during hydration, so the clock renders only on the client
  const clockSeconds = useSyncExternalStore(
    subscribeToClock,
    getClockSeconds,
    getServerClockSeconds,
  );

  const [status, setStatus] = useState<
    "idle" | "sending" | "success" | "error"
  >("idle");

  const [feedback, setFeedback] = useState<string | null>(null);

  const turnstileRef = useRef<HTMLDivElement | null>(null);
  const widgetIdRef = useRef<string | null>(null);

  useEffect(() => {
    const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY;
    if (!siteKey) return;

    function renderWidget() {
      if (!siteKey) return;
      try {
        if (window.turnstile && turnstileRef.current) {
          // render returns an integer widget id
          widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
            sitekey: siteKey,
          });
        }
      } catch (e) {
        console.warn("Turnstile render error", e);
      }
    }

    if (window.turnstile) {
      renderWidget();
    } else {
      const s = document.createElement("script");
      s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js";
      s.async = true;
      s.defer = true;
      s.onload = renderWidget;
      document.head.appendChild(s);
    }
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setStatus("sending");
    setFeedback(null);
    // Cloudflare Turnstile token (if configured)
    try {
      const siteKey = process.env.NEXT_PUBLIC_TURNSTILE_SITEKEY;
      let token: string | null = null;

      if (siteKey && window.turnstile && widgetIdRef.current != null) {
        try {
          token = window.turnstile.getResponse(widgetIdRef.current);
        } catch (e) {
          console.warn("Turnstile getResponse error", e);
        }
      }

      const payload = { ...formState, cf_turnstile_token: token };

      const res = await fetch("/api/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });

      const data = await res.json();

      if (!res.ok) {
        setStatus("error");
        setFeedback(data?.error || "Failed to send message");
        return;
      }

      setStatus("success");
      setFeedback("Message sent — thanks! I will get back to you soon.");
      setFormState({ name: "", email: "", message: "", website: "" });

      // reset Turnstile widget if available
      try {
        if (window.turnstile && widgetIdRef.current != null) {
          window.turnstile.reset(widgetIdRef.current);
        }
      } catch {
        // ignore reset errors
      }
    } catch (err) {
      console.error(err);
      setStatus("error");
      setFeedback("Network error — please try again later.");
    }
  };

  return (
    <section
      id="contact"
      className="relative py-32 px-6 overflow-hidden"
    >
      <div className="max-w-5xl mx-auto relative z-30">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={REVEAL_TRANSITION}
        >
          <SectionHeading
            eyebrow="Engagement"
            heading={contact.heading}
            align="left"
            className="mb-6"
          />
          <Markdown
            html={contact.body}
            className="mb-16 text-lg md:text-xl text-muted-foreground max-w-2xl leading-relaxed"
          />
        </motion.div>

        <div className="grid md:grid-cols-[1.5fr_1fr] gap-12 md:gap-20">
          {/* Contact Form */}
          <motion.form
            initial={{ opacity: 0, x: -15 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ ...REVEAL_TRANSITION, delay: 0.2 }}
            onSubmit={handleSubmit}
            className="relative space-y-6 border border-hairline bg-card backdrop-blur-sm p-6 sm:p-8"
          >
            <FrameCorners />
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="flex flex-col gap-2">
                <label htmlFor="contact-name" className="data-label text-muted-foreground">
                  Name
                </label>
                <input
                  id="contact-name"
                  type="text"
                  placeholder="John Doe"
                  value={formState.name}
                  onChange={(e) =>
                    setFormState({ ...formState, name: e.target.value })
                  }
                  className="w-full px-4 py-3 bg-transparent border border-hairline text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus:border-accent transition-colors"
                  required
                />
              </div>
              <div className="flex flex-col gap-2">
                <label htmlFor="contact-email" className="data-label text-muted-foreground">
                  Email
                </label>
                <input
                  id="contact-email"
                  type="email"
                  placeholder="john@example.com"
                  value={formState.email}
                  onChange={(e) =>
                    setFormState({ ...formState, email: e.target.value })
                  }
                  className="w-full px-4 py-3 bg-transparent border border-hairline text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus:border-accent transition-colors"
                  required
                />
              </div>
            </div>
            <div className="flex flex-col gap-2">
              <label htmlFor="contact-message" className="data-label text-muted-foreground">
                Message
              </label>
              <textarea
                id="contact-message"
                placeholder="How can I help you?"
                rows={5}
                value={formState.message}
                onChange={(e) =>
                  setFormState({ ...formState, message: e.target.value })
                }
                className="w-full px-4 py-3 bg-transparent border border-hairline text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus:border-accent transition-colors resize-none"
                required
              />
            </div>

            {/* Honeypot field - hide from users but present for bots to fill */}
            <div className="hidden" aria-hidden="true">
              <label htmlFor="website" className="sr-only">
                Website
              </label>
              <input
                id="website"
                name="website"
                type="text"
                autoComplete="off"
                tabIndex={-1}
                value={formState.website}
                onChange={(e) =>
                  setFormState({ ...formState, website: e.target.value })
                }
                className="opacity-0 h-0 w-0"
              />
            </div>

            {/* Cloudflare Turnstile widget placeholder */}
            <div>
              <div id="cf-turnstile" ref={turnstileRef} />
            </div>

            <div className="flex flex-col gap-4">
              <button
                id="contact-submit-button"
                type="submit"
                disabled={status === "sending"}
                className="data-label w-full sm:w-max px-10 py-4 bg-foreground text-background hover:bg-accent transition-colors disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer"
              >
                {status === "sending" ? "Dispatching..." : "Send Message"}
              </button>

              {feedback && (
                <p
                  id="contact-feedback-message"
                  role="status"
                  className={`text-sm ${
                    status === "success" ? "text-foreground" : "text-destructive"
                  }`}
                >
                  {feedback}
                </p>
              )}
            </div>
          </motion.form>

          {/* Social Links */}
          <motion.div
            initial={{ opacity: 0, x: 15 }}
            whileInView={{ opacity: 1, x: 0 }}
            viewport={{ once: true, margin: "-100px" }}
            transition={{ ...REVEAL_TRANSITION, delay: 0.4 }}
            className="space-y-8"
          >
            <h3 className="data-label text-muted-foreground">Orbital Links</h3>
            <div className="flex flex-col border-t border-hairline">
              {contact.socialLinks.map((link) => {
                const isMail = link.url.startsWith("mailto:");
                return (
                  <a
                    key={link.label}
                    href={link.url}
                    target={isMail ? undefined : "_blank"}
                    rel={isMail ? undefined : "noopener noreferrer"}
                    className="group flex items-center justify-between border-b border-hairline py-4 text-foreground transition-colors hover:text-accent"
                  >
                    <div className="flex items-center gap-4">
                      <span className="text-muted-foreground transition-colors group-hover:text-accent" aria-hidden="true">
                        {iconMap[link.icon]}
                      </span>
                      <span className="text-sm">
                        {link.label}
                        {!isMail && <span className="sr-only"> (opens in a new tab)</span>}
                      </span>
                    </div>
                    <span className="data-label text-muted-foreground transition-colors group-hover:text-accent" aria-hidden="true">
                      ↗
                    </span>
                  </a>
                );
              })}
            </div>

            <div>
              <p className="data-label leading-loose text-muted-foreground">
                LOC: MANILA, PH <br />
                TIME:{" "}
                {clockSeconds !== null
                  ? formatManilaTime(clockSeconds)
                  : "--:--:--"}{" "}
                PHT
              </p>
            </div>
          </motion.div>
        </div>
      </div>
    </section>
  );
}
