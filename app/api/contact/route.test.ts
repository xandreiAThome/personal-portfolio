import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const sendMail = vi.hoisted(() => vi.fn(async () => ({ messageId: "test" })));

vi.mock("nodemailer", () => ({
  default: { createTransport: () => ({ sendMail }) },
}));

import { POST } from "./route";

const validBody = {
  name: "Juan Tamad",
  email: "juan@example.com",
  message: "Hello there",
  "cf-turnstile-response": "test-token",
};

function mockSiteverify(result: unknown, ok = true) {
  const fetchMock = vi.fn(async () => ({
    ok,
    json: async () => result,
  }));
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

function post(body: unknown) {
  return POST(
    new Request("http://localhost/api/contact", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    }),
  );
}

beforeEach(() => {
  sendMail.mockClear();
  vi.stubEnv("TURNSTILE_SECRET", "test-secret");
  vi.stubEnv("TURNSTILE_HOSTNAMES", "localhost,127.0.0.1");
  vi.stubEnv("SMTP_HOST", "smtp.example.com");
  vi.stubEnv("SMTP_USER", "user@example.com");
  vi.stubEnv("SMTP_PASS", "secret");
  vi.stubEnv("CONTACT_TO", "owner@example.com");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
});

describe("POST /api/contact Turnstile gate", () => {
  it("rejects a missing token without calling siteverify or sending mail", async () => {
    const fetchMock = mockSiteverify({ success: true });
    const bodyWithoutToken = { ...validBody, "cf-turnstile-response": undefined };

    const res = await post(bodyWithoutToken);

    expect(res.status).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("rejects when the secret is not configured (fail closed)", async () => {
    vi.stubEnv("TURNSTILE_SECRET", "");
    mockSiteverify({ success: true, action: "contact", hostname: "localhost" });

    const res = await post(validBody);

    expect(res.status).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("rejects when siteverify reports failure", async () => {
    mockSiteverify({ success: false, "error-codes": ["invalid-input-response"] });

    const res = await post(validBody);

    expect(res.status).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("rejects a token minted for a different action", async () => {
    mockSiteverify({ success: true, action: "signup", hostname: "localhost" });

    const res = await post(validBody);

    expect(res.status).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("rejects a token minted for a different hostname", async () => {
    mockSiteverify({ success: true, action: "contact", hostname: "evil.example.com" });

    const res = await post(validBody);

    expect(res.status).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("rejects when siteverify is unreachable or errors", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => {
        throw new Error("network down");
      }),
    );

    const res = await post(validBody);

    expect(res.status).toBe(403);
    expect(sendMail).not.toHaveBeenCalled();
  });

  it("sends the email for a valid token with the expected action and hostname", async () => {
    const fetchMock = mockSiteverify({
      success: true,
      action: "contact",
      hostname: "localhost",
    });

    const res = await post(validBody);

    expect(res.status).toBe(200);
    await expect(res.json()).resolves.toEqual({ ok: true });
    expect(sendMail).toHaveBeenCalledOnce();

    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(init.body).toBeInstanceOf(URLSearchParams);
    const params = init.body as URLSearchParams;
    expect(params.get("secret")).toBe("test-secret");
    expect(params.get("response")).toBe("test-token");
  });
});
