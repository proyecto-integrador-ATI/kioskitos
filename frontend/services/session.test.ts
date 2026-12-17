import { describe, expect, it } from "vitest";

import { fakeJwt } from "../test/jwt";
import { isTokenExpired } from "./auth";
import { expiredLoginUrl, safeNextPath } from "./session";

describe("isTokenExpired", () => {
  it("accepts a token whose exp is still ahead", () => {
    expect(isTokenExpired(fakeJwt(60))).toBe(false);
  });

  it.each([
    ["past exp", fakeJwt(-1)],
    ["no token", null],
    ["not a JWT", "jwt"],
    ["unreadable payload", "header.%%%.signature"],
    ["no exp claim", `header.${btoa(JSON.stringify({ sub: "u1" }))}.signature`],
  ])("treats %s as expired", (_, token) => {
    expect(isTokenExpired(token)).toBe(true);
  });

  it("reads base64url payloads without padding", () => {
    const payload = btoa(JSON.stringify({ exp: 4102444800, name: "Ñandú??>" }))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(isTokenExpired(`header.${payload}.signature`)).toBe(false);
  });
});

describe("safeNextPath", () => {
  it("keeps a path inside the app, with its query", () => {
    expect(safeNextPath("/projects/p1?tab=tasks")).toBe("/projects/p1?tab=tasks");
  });

  it.each([null, "", "clients", "//evil.example", "/\\evil.example", "https://evil.example"])(
    "rejects %j",
    (next) => {
      expect(safeNextPath(next)).toBeNull();
    },
  );
});

describe("expiredLoginUrl", () => {
  it("encodes the page to come back to", () => {
    expect(expiredLoginUrl("/projects/p1?tab=tasks")).toBe("/login?expired=1&next=%2Fprojects%2Fp1%3Ftab%3Dtasks");
  });

  it("leaves next out when it would point back to the login", () => {
    expect(expiredLoginUrl("/login")).toBe("/login?expired=1");
  });
});
