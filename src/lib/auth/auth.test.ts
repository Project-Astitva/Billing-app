import { SignJWT } from "jose";
import { beforeAll, describe, expect, it } from "vitest";
import { generateTemporaryPassword, hashPassword, passwordProblem, verifyPassword } from "./password";
import { PERMISSION_PRESETS, hasPermission, normalizePermissions } from "./permissions";
import { SESSION_MAX_AGE_SECONDS, safeRedirectPath, signSessionToken, verifySessionToken } from "./session-token";

beforeAll(() => {
  process.env.SESSION_SECRET = "test-secret-that-is-at-least-32-characters-long";
});

describe("permissions", () => {
  it("admins have every permission, users only their own", () => {
    expect(hasPermission({ role: "admin", permissions: [] }, "payments.record")).toBe(true);
    expect(hasPermission({ role: "user", permissions: ["bills.view"] }, "bills.view")).toBe(true);
    expect(hasPermission({ role: "user", permissions: ["bills.view"] }, "bills.create")).toBe(false);
  });

  it("drops unknown keys and duplicates", () => {
    expect(normalizePermissions(["bills.create", "hack.everything", "bills.view", "bills.view"])).toEqual([
      "bills.view",
      "bills.create",
    ]);
  });

  it("has the presets from the plan", () => {
    expect(PERMISSION_PRESETS.viewer.permissions).toEqual(["bills.view", "bills.download"]);
    expect(PERMISSION_PRESETS.billing_staff.permissions).toEqual([
      "bills.view",
      "bills.create",
      "bills.edit",
      "bills.download",
    ]);
    expect(PERMISSION_PRESETS.manager.permissions).toHaveLength(9);
  });
});

describe("passwords", () => {
  it("enforces the rules", () => {
    expect(passwordProblem("short")).toMatch(/at least 10/);
    expect(passwordProblem(" leading-space-pass")).toMatch(/space/);
    expect(passwordProblem("é".repeat(40))).toMatch(/too long/); // 80 bytes
    expect(passwordProblem("a-good-password-1")).toBeNull();
  });

  it("hashes and verifies; the hash never contains the password", async () => {
    const hash = await hashPassword("correct horse battery");
    expect(hash).not.toContain("correct");
    expect(await verifyPassword("correct horse battery", hash)).toBe(true);
    expect(await verifyPassword("wrong horse battery", hash)).toBe(false);
  });

  it("generates readable temporary passwords that pass the rules", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 50; i++) {
      const pw = generateTemporaryPassword();
      expect(pw).toMatch(/^[A-Za-z2-9]{4}-[A-Za-z2-9]{4}-[A-Za-z2-9]{4}$/);
      expect(pw).not.toMatch(/[01OIl]/);
      expect(passwordProblem(pw)).toBeNull();
      seen.add(pw);
    }
    expect(seen.size).toBe(50);
  });
});

describe("session tokens", () => {
  const claims = { userId: "user_1", sessionVersion: 3, mustChangePassword: true };

  it("round-trips", async () => {
    expect(await verifySessionToken(await signSessionToken(claims))).toEqual(claims);
  });

  it("rejects missing, tampered and foreign tokens", async () => {
    expect(await verifySessionToken(undefined)).toBeNull();
    const token = await signSessionToken(claims);
    const [header, , signature] = token.split(".");
    const forgedPayload = Buffer.from(JSON.stringify({ sub: "admin", sv: 1 })).toString("base64url");
    expect(await verifySessionToken(`${header}.${forgedPayload}.${signature}`)).toBeNull();

    const otherSecret = new TextEncoder().encode("another-secret-also-32-characters-long!!");
    const foreign = await new SignJWT({ sv: 1 }).setProtectedHeader({ alg: "HS256" }).setSubject("x").sign(otherSecret);
    expect(await verifySessionToken(foreign)).toBeNull();
  });

  it("expires after 48 hours", async () => {
    const hoursAgo = (h: number) => new Date(Date.now() - h * 60 * 60 * 1000);
    expect(SESSION_MAX_AGE_SECONDS).toBe(48 * 60 * 60);
    expect(await verifySessionToken(await signSessionToken(claims, hoursAgo(49)))).toBeNull();
    expect(await verifySessionToken(await signSessionToken(claims, hoursAgo(47)))).not.toBeNull();
  });

  it("refuses to work without a proper secret", async () => {
    const saved = process.env.SESSION_SECRET;
    process.env.SESSION_SECRET = "too-short";
    await expect(signSessionToken(claims)).rejects.toThrow(/SESSION_SECRET/);
    process.env.SESSION_SECRET = saved;
  });
});

describe("safeRedirectPath", () => {
  it("allows own pages only", () => {
    expect(safeRedirectPath("/admin/users?deleted=1")).toBe("/admin/users?deleted=1");
    expect(safeRedirectPath("https://evil.com")).toBe("/");
    expect(safeRedirectPath("//evil.com")).toBe("/");
    expect(safeRedirectPath("/\\evil.com")).toBe("/");
    expect(safeRedirectPath("")).toBe("/");
    expect(safeRedirectPath("/login")).toBe("/");
  });

  // Regression: browsers drop tabs/newlines from addresses, so these used to become "//evil.com".
  it("refuses control characters and backslashes that browsers would turn into another site", () => {
    for (const trick of ["/\t/evil.com", "/\n/evil.com", "/\r/evil.com", "/\u0000/evil.com", "/\\/evil.com", "/bills\\..\\..\\evil"]) {
      expect(safeRedirectPath(trick)).toBe("/");
    }
  });

  it("keeps the query and fragment, refuses login pages in any spelling and very long values", () => {
    expect(safeRedirectPath("/bills?view=draft#top")).toBe("/bills?view=draft#top");
    expect(safeRedirectPath("/./login")).toBe("/");
    expect(safeRedirectPath("/bills/../change-password")).toBe("/");
    expect(safeRedirectPath("javascript:alert(1)")).toBe("/");
    expect(safeRedirectPath(`/${"a".repeat(2001)}`)).toBe("/");
  });
});
