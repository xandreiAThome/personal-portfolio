"use client";

import type React from "react";
import { CiLinkedin } from "react-icons/ci";
import { motion } from "motion/react";
import { REVEAL_TRANSITION } from "@/lib/motion";
import { Starfield } from "@/components/atoms/starfield";
import { H2 } from "@/components/atoms/heading";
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
      className="relative py-32 px-6 bg-linear-to-b from-background/40 to-background overflow-hidden"
    >
      <Starfield className="absolute inset-0 opacity-60 " />
      <div className="max-w-5xl mx-auto relative z-30">
        <motion.div
          initial={{ opacity: 0, y: 20 }}
          whileInView={{ opacity: 1, y: 0 }}
          viewport={{ once: true, margin: "-100px" }}
          transition={REVEAL_TRANSITION}
        >
          <div className="flex items-center gap-2 mb-4">
            <span className="text-secondary-text tracking-widest text-[10px] uppercase font-mono">
              Engagement
            </span>
            <div className="w-8 h-px bg-white/10" />
          </div>
          <H2 className="mb-6 text-4xl md:text-5xl tracking-tighter">
            {contact.heading}
          </H2>
          <Markdown
            html={contact.body}
            className="mb-16 text-lg md:text-xl text-foreground/60 max-w-2xl leading-relaxed tracking-tight"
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
            className="space-y-6"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="space-y-2">
                <label htmlFor="contact-name" className="text-[10px] uppercase font-mono tracking-widest text-foreground/40 px-1">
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
                  className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-foreground placeholder:text-foreground/20 focus:outline-none focus:border-primary/50 focus:bg-white/8 transition-all"
                  required
                />
              </div>
              <div className="space-y-2">
                <label htmlFor="contact-email" className="text-[10px] uppercase font-mono tracking-widest text-foreground/40 px-1">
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
                  className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-foreground placeholder:text-foreground/20 focus:outline-none focus:border-primary/50 focus:bg-white/8 transition-all"
                  required
                />
              </div>
            </div>
            <div className="space-y-2">
              <label htmlFor="contact-message" className="text-[10px] uppercase font-mono tracking-widest text-foreground/40 px-1">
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
                className="w-full px-4 py-3 rounded-xl bg-white/5 border border-white/10 text-foreground placeholder:text-foreground/20 focus:outline-none focus:border-primary/50 focus:bg-white/8 transition-all resize-none"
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
                className="w-full sm:w-max px-10 py-4 bg-primary text-primary-foreground rounded-full hover:bg-primary/90 transition-all hover:scale-[1.02] font-semibold text-sm tracking-tight disabled:opacity-60 disabled:cursor-not-allowed shadow-lg shadow-primary/20"
              >
                {status === "sending" ? "Dispatching..." : "Send Message"}
              </button>

              {feedback && (
                <p
                  id="contact-feedback-message"
                  role="status"
                  className={`text-sm px-1 font-medium ${
                    status === "success" ? "text-secondary-text" : "text-destructive"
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
            <h3 className="text-xs font-mono uppercase tracking-[0.2em] text-foreground/40">
              Orbital Links
            </h3>
            <div className="flex flex-col gap-4">
              {contact.socialLinks.map((link) => {
                const isMail = link.url.startsWith("mailto:");
                return (
                  <a
                    key={link.label}
                    href={link.url}
                    target={isMail ? undefined : "_blank"}
                    rel={isMail ? undefined : "noopener noreferrer"}
                    className="flex items-center justify-between p-5 rounded-2xl bg-white/5 border border-white/5 hover:border-primary/30 hover:bg-white/8 transition-all group"
                  >
                    <div className="flex items-center gap-4">
                      <span className="p-2.5 rounded-lg bg-white/5 text-primary group-hover:scale-110 transition-transform">
                        {iconMap[link.icon]}
                      </span>
                      <span className="text-sm font-medium tracking-tight group-hover:text-primary-text transition-colors">
                        {link.label}
                        {!isMail && <span className="sr-only"> (opens in a new tab)</span>}
                      </span>
                    </div>
                    <div className="w-1.5 h-1.5 rounded-full bg-white/10 group-hover:bg-primary transition-colors shadow-[0_0_8px_transparent] group-hover:shadow-primary/50" />
                  </a>
                );
              })}
            </div>

            <div className="pt-8 border-t border-white/5">
              <p className="sm:text-lg text-base text-foreground/40 font-mono leading-loose">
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
