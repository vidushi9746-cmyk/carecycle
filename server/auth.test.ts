import { describe, expect, it } from "vitest";
process.env.JWT_SECRET ||= "test-secret-test-secret";
const { hashPassword, verifyPassword, signSession } = await import("./_core/auth.js");

describe("password auth", () => {
  it("hashes and verifies passwords", async () => {
    const h = await hashPassword("correct horse");
    expect(h).toMatch(/^[0-9a-f]{32}:[0-9a-f]{128}$/);
    expect(await verifyPassword("correct horse", h)).toBe(true);
    expect(await verifyPassword("wrong", h)).toBe(false);
    expect(await verifyPassword("x", "garbage")).toBe(false);
  });
  it("signs a session token", async () => {
    expect((await signSession(1)).split(".")).toHaveLength(3);
  });
});
