import { NextResponse } from "next/server";
import nodemailer from "nodemailer";

type Body = {
  name?: string;
  email?: string;
  message?: string;
  website?: string; // honeypot
  "cf-turnstile-response"?: string;
};

type SiteverifyResult = {
  success?: boolean;
  action?: string;
  hostname?: string;
  "error-codes"?: string[];
};

/** The Turnstile widget on the contact form renders with this action. */
const EXPECTED_ACTION = "contact";

/** Hostnames the widget may run on for this deployment (`TURNSTILE_HOSTNAMES`, comma-separated). */
function expectedHostnames() {
  return new Set(
    (process.env.TURNSTILE_HOSTNAMES ?? "")
      .split(",")
      .map((hostname) => hostname.trim())
      .filter(Boolean),
  );
}

/**
 * Canonical Turnstile siteverify. Returns the result only when the token is
 * valid for this form — `success`, the expected action, and an approved
 * frontend hostname — and `null` on any failure, so callers fail closed.
 */
async function verifyTurnstile(
  token: unknown,
  ip?: string,
): Promise<SiteverifyResult | null> {
  const secret = process.env.TURNSTILE_SECRET;
  const hostnames = expectedHostnames();

  if (
    typeof token !== "string" ||
    token.length === 0 ||
    token.length > 2048 ||
    !secret ||
    hostnames.size === 0
  ) {
    return null;
  }

  let result: SiteverifyResult;
  try {
    const res = await fetch(
      "https://challenges.cloudflare.com/turnstile/v0/siteverify",
      {
        method: "POST",
        headers: { "Content-Type": "application/x-www-form-urlencoded" },
        signal: AbortSignal.timeout(10_000),
        body: new URLSearchParams({
          secret,
          response: token,
          ...(ip && ip !== "unknown" ? { remoteip: ip } : {}),
        }),
      },
    );
    if (!res.ok) return null;
    result = (await res.json()) as SiteverifyResult;
  } catch {
    return null;
  }

  if (
    !result.success ||
    result.action !== EXPECTED_ACTION ||
    !result.hostname ||
    !hostnames.has(result.hostname)
  ) {
    console.warn("Turnstile verification failed", result["error-codes"]);
    return null;
  }
  return result;
}

export async function POST(req: Request) {
  try {
    const body = (await req.json()) as Body;
    const { name, email, message, website } = body;
    const turnstileToken = body["cf-turnstile-response"];

    // Check for required fields first
    if (!name || !email || !message) {
      return NextResponse.json({ error: "Missing fields" }, { status: 400 });
    }

    // Honeypot: reject obvious bots
    if (website && website.trim() !== "") {
      console.warn("Honeypot triggered - rejecting submission");
      return NextResponse.json({ error: "Spam detected" }, { status: 400 });
    }

    // Determine client IP for rate-limiting and Turnstile verification
    const ip =
      (req.headers.get("x-forwarded-for") || "").split(",")[0]?.trim() ||
      req.headers.get("x-real-ip") ||
      "unknown";

    // Bot protection: require a valid Turnstile token before doing anything
    // else. Fails closed when the secret or hostname allowlist is missing.
    if (!turnstileToken) {
      return NextResponse.json(
        {
          error:
            "Please complete the Turnstile captcha verification before submitting",
        },
        { status: 403 },
      );
    }
    const verified = await verifyTurnstile(turnstileToken, ip);
    if (!verified) {
      return NextResponse.json(
        { error: "Turnstile verification failed — please try again" },
        { status: 403 },
      );
    }

    // Attempt to send an email notification if SMTP is configured
    const SMTP_HOST = process.env.SMTP_HOST;
    const SMTP_PORT = process.env.SMTP_PORT;
    const SMTP_USER = process.env.SMTP_USER;
    const SMTP_PASS = process.env.SMTP_PASS;
    const CONTACT_TO = process.env.CONTACT_TO; // recipient (your email)
    const CONTACT_FROM = process.env.CONTACT_FROM || SMTP_USER;

    if (SMTP_HOST && SMTP_USER && SMTP_PASS && CONTACT_TO) {
      try {
        const transporter = nodemailer.createTransport({
          host: SMTP_HOST,
          port: SMTP_PORT ? Number(SMTP_PORT) : 587,
          secure: SMTP_PORT === "465",
          auth: {
            user: SMTP_USER,
            pass: SMTP_PASS,
          },
        });

        await transporter.sendMail({
          from: CONTACT_FROM,
          to: CONTACT_TO,
          subject: `New message from portfolio: ${name}`,
          text: `Name: ${name}\nEmail: ${email}\n\n${message}`,
          html: `<p><strong>Name:</strong> ${name}</p><p><strong>Email:</strong> ${email}</p><p>${message}</p>`,
        });

        return NextResponse.json({ ok: true });
      } catch (mailErr) {
        console.error("Error sending contact email:", mailErr);
        return NextResponse.json(
          { error: "Failed to send email" },
          { status: 500 },
        );
      }
    }

    return NextResponse.json(
      {
        error: "Email configuration missing",
      },
      { status: 500 },
    );
  } catch (err) {
    console.error("/api/contact error:", err);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
