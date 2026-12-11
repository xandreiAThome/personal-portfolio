"use client";

import type React from "react";
import { useEffect, useRef, useState } from "react";
import { cn } from "@/lib/utils";

type TurnstileAPI = {
  render: (
    container: HTMLElement,
    options: { sitekey: string; appearance?: "always" | "execute" | "interaction-only" },
  ) => string;
  getResponse: (widgetId: string) => string;
  reset: (widgetId: string) => void;
};

declare global {
  interface Window {
    turnstile?: TurnstileAPI;
  }
}

/** The classes of the form's text fields. On focus, the hairline turns to warm white ink. */
const FIELD =
  "w-full px-3.5 py-2.5 bg-background/40 border border-hairline text-foreground placeholder:text-muted-foreground/60 focus-visible:outline-none focus:border-foreground transition-colors";

interface ContactFormProps {
  /** Smaller type and fields, for the phone caption. */
  compact?: boolean;
  /** The number of text rows of the message field. */
  messageRows?: number;
  className?: string;
}

/**
 * The contact form: name, email and message, sent as JSON to `/api/contact`
 * (SMTP on the server). A hidden honeypot field catches bots. If
 * `NEXT_PUBLIC_TURNSTILE_SITEKEY` is set, the Cloudflare Turnstile widget
 * loads, shows only when Cloudflare asks for a challenge, and its token goes
 * with the message. Render it once per page, so the
 * widget and its ids stay unique.
 */
export function ContactForm({ compact = false, messageRows = 5, className }: ContactFormProps) {
  const [formState, setFormState] = useState({
    name: "",
    email: "",
    message: "",
    website: "", // honeypot
  });

  const [status, setStatus] = useState<"idle" | "sending" | "success" | "error">("idle");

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
          // `interaction-only`: the widget takes no space unless Cloudflare asks the visitor for a challenge.
          widgetIdRef.current = window.turnstile.render(turnstileRef.current, {
            sitekey: siteKey,
            appearance: "interaction-only",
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

  const label = cn("data-label text-muted-foreground", compact && "text-[10px]");
  const field = cn(FIELD, compact ? "px-3 py-2 text-[13px]" : "text-sm");
  const fieldGroup = cn("flex flex-col", compact ? "gap-1" : "gap-1.5");

  return (
    <form onSubmit={handleSubmit} className={cn(compact ? "space-y-2.5" : "space-y-4", className)}>
      <div className={cn("grid grid-cols-2", compact ? "gap-2.5" : "gap-3")}>
        <div className={fieldGroup}>
          <label htmlFor="contact-name" className={label}>
            Name
          </label>
          <input
            id="contact-name"
            type="text"
            placeholder="John Doe"
            value={formState.name}
            onChange={(e) => setFormState({ ...formState, name: e.target.value })}
            className={field}
            required
          />
        </div>
        <div className={fieldGroup}>
          <label htmlFor="contact-email" className={label}>
            Email
          </label>
          <input
            id="contact-email"
            type="email"
            placeholder="john@example.com"
            value={formState.email}
            onChange={(e) => setFormState({ ...formState, email: e.target.value })}
            className={field}
            required
          />
        </div>
      </div>
      <div className={fieldGroup}>
        <label htmlFor="contact-message" className={label}>
          Message
        </label>
        <textarea
          id="contact-message"
          placeholder="How can I help you?"
          rows={messageRows}
          value={formState.message}
          onChange={(e) => setFormState({ ...formState, message: e.target.value })}
          className={cn(field, "resize-none")}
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
          onChange={(e) => setFormState({ ...formState, website: e.target.value })}
          className="opacity-0 h-0 w-0"
        />
      </div>

      {/* Cloudflare Turnstile widget. Before it renders, it takes no space in the form. */}
      <div id="cf-turnstile" ref={turnstileRef} className="empty:hidden" />

      <div className="flex flex-col gap-3">
        <button
          id="contact-submit-button"
          type="submit"
          disabled={status === "sending"}
          className={cn(
            "data-label w-full bg-foreground text-background hover:bg-foreground/80 transition-colors focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-accent focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-60 disabled:cursor-not-allowed cursor-pointer",
            compact ? "py-2.5" : "py-3.5",
          )}
        >
          {status === "sending" ? "Dispatching..." : "Send Message"}
        </button>

        {feedback && (
          <p
            id="contact-feedback-message"
            role="status"
            className={cn(
              compact ? "text-[13px]" : "text-sm",
              status === "success" ? "text-foreground" : "text-destructive",
            )}
          >
            {feedback}
          </p>
        )}
      </div>
    </form>
  );
}
