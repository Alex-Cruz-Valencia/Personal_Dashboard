import { expect, test } from "vitest";
import { randomBytes } from "node:crypto";
import { seal, unseal } from "./seal";

test("round-trips, and each seal is different", () => {
  const key = randomBytes(32);
  const a = seal(key, '{"x":1}');
  expect(unseal(key, a)).toBe('{"x":1}');
  expect(seal(key, '{"x":1}')).not.toBe(a);
  expect(seal(key, "todoist-token-plaintext")).not.toContain("plaintext");
});

test("the wrong key or a changed byte can't open it", () => {
  const key = randomBytes(32);
  const a = seal(key, "secret");
  expect(() => unseal(randomBytes(32), a)).toThrow();
  const parts = a.split(".");
  parts[3] = Buffer.from("other").toString("base64url");
  expect(() => unseal(key, parts.join("."))).toThrow();
  expect(() => unseal(key, "garbage")).toThrow();
});
