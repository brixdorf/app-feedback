import { expect, test } from "vite-plus/test";
import { createLimits } from "../src/limits.ts";

const hour = 60 * 60 * 1000;

test("5 per IP per hour, per app, rolling", () => {
  const take = createLimits();
  for (let i = 0; i < 5; i++) expect(take("a", "1.1.1.1", i)).toBe(true);
  expect(take("a", "1.1.1.1", 10)).toBe(false);
  expect(take("a", "2.2.2.2", 10)).toBe(true);
  expect(take("b", "1.1.1.1", 10)).toBe(true);
  expect(take("a", "1.1.1.1", hour)).toBe(true);
});

test("50 per app in any 24 hours, rolling", () => {
  const take = createLimits();
  for (let i = 0; i < 50; i++) expect(take("a", `ip${i}`, i)).toBe(true);
  expect(take("a", "new", 100)).toBe(false);
  expect(take("b", "new", 100)).toBe(true);
  expect(take("a", "new", 24 * hour)).toBe(true);
});

test("a refused request doesn't use up a slot", () => {
  const take = createLimits();
  for (let i = 0; i < 5; i++) take("a", "1.1.1.1", 0);
  for (let i = 0; i < 100; i++) expect(take("a", "1.1.1.1", 1)).toBe(false);
  for (let i = 0; i < 45; i++) expect(take("a", `ip${i}`, 2)).toBe(true);
});
