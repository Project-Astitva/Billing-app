import { describe, expect, it } from "vitest";
import { contentSecurityPolicy, securityHeaders } from "./security-headers";

const header = (isDev: boolean, key: string) => securityHeaders(isDev).find((h) => h.key === key)?.value;

describe("security headers", () => {
  it("production: strict CSP, no eval, HTTPS enforced, no framing", () => {
    const csp = contentSecurityPolicy(false);
    expect(csp).toContain("default-src 'self'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("upgrade-insecure-requests");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toMatch(/ws:|\*/);
    expect(header(false, "Strict-Transport-Security")).toMatch(/max-age=\d{8}/);
    expect(header(false, "X-Frame-Options")).toBe("DENY");
    expect(header(false, "X-Content-Type-Options")).toBe("nosniff");
    expect(header(false, "Referrer-Policy")).toBe("strict-origin-when-cross-origin");
  });

  it("allows only what the OCR reader needs from outside the site", () => {
    const csp = contentSecurityPolicy(false);
    const external = [...new Set(csp.match(/https:\/\/[^\s;]+/g))];
    expect(external).toEqual(["https://cdn.jsdelivr.net"]);
    expect(csp).toMatch(/worker-src 'self' blob:/);
  });

  it("development adds only hot-reload needs and no HSTS on plain-HTTP localhost", () => {
    expect(contentSecurityPolicy(true)).toContain("'unsafe-eval'");
    expect(header(true, "Strict-Transport-Security")).toBeUndefined();
  });
});
