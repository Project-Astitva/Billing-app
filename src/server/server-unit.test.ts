import { describe, expect, it } from "vitest";
import { sanitizeForAudit } from "./audit";
import { userInputSchema } from "./users/schemas";

describe("sanitizeForAudit", () => {
  it("removes secrets at any depth and keeps the rest", () => {
    const result = sanitizeForAudit({
      email: "a@b.in",
      passwordHash: "$2b$12$...",
      mustChangePassword: true,
      nested: { token: "abc", newPassword: "x", keep: 1 },
      when: new Date("2026-12-23T10:00:00Z"),
    });
    expect(result).toEqual({
      email: "a@b.in",
      mustChangePassword: true,
      nested: { keep: 1 },
      when: "2026-12-23T10:00:00.000Z",
    });
  });
});

describe("userInputSchema", () => {
  const valid = { name: " Riya ", username: " Riya.Patel ", role: "user", permissions: ["bills.view"], telegramUserId: "" };

  it("cleans up input", () => {
    expect(userInputSchema.parse(valid)).toEqual({
      name: "Riya",
      username: "riya.patel",
      role: "user",
      permissions: ["bills.view"],
      telegramUserId: null,
    });
  });

  it("drops permissions for admins and unknown permission keys", () => {
    expect(userInputSchema.parse({ ...valid, role: "admin" }).permissions).toEqual([]);
    expect(userInputSchema.parse({ ...valid, permissions: ["bills.view", "root"] }).permissions).toEqual(["bills.view"]);
  });

  it("rejects bad values", () => {
    for (const username of ["ab", "riya patel", "riya@example.com", "-riya", "a".repeat(33), ""]) {
      expect(userInputSchema.safeParse({ ...valid, username }).success, username).toBe(false);
    }
    for (const username of ["riya", "riya_p", "riya-2", "r.patel", "007", "a".repeat(32)]) {
      expect(userInputSchema.safeParse({ ...valid, username }).success, username).toBe(true);
    }
    expect(userInputSchema.safeParse({ ...valid, name: "  " }).success).toBe(false);
    expect(userInputSchema.safeParse({ ...valid, role: "superuser" }).success).toBe(false);
    expect(userInputSchema.safeParse({ ...valid, telegramUserId: "12ab" }).success).toBe(false);
    expect(userInputSchema.parse({ ...valid, telegramUserId: " 123456789 " }).telegramUserId).toBe("123456789");
  });
});
