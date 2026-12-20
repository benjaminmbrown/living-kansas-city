import { describe, expect, it } from "vitest";
import { check, CITY } from "../shared/city.ts";

/**
 * Analytics are opt-in per city and their settings feed the page security policy, so a typo must stop the server at startup
 * instead of loading a script from the wrong host or sending data under a malformed id.
 */
const UM = { script: "https://analytics.example.org/script.js", website: "2a92157f-03e3-4ec0-8a4f-226b595c7c21" };
describe("analytics settings", () => {
  it("accepts a Umami counter and a GA4 measurement id, and a city without analytics", () => {
    expect(() => check({ ...CITY, analytics: { umami: UM, ga4: "G-L4BFQKMNYX" } }, CITY.id)).not.toThrow();
    expect(() => check({ ...CITY, analytics: undefined }, CITY.id)).not.toThrow();
  });
  it("rejects a script that is not https, a bad website id, or a GA4 id of the wrong shape", () => {
    expect(() => check({ ...CITY, analytics: { umami: { ...UM, script: "http://analytics.example.org/script.js" } } }, CITY.id)).toThrow(/analytics/);
    expect(() => check({ ...CITY, analytics: { umami: { ...UM, website: "abc" } } }, CITY.id)).toThrow(/analytics/);
    expect(() => check({ ...CITY, analytics: { ga4: "UA-12345-1" } }, CITY.id)).toThrow(/analytics/);
  });
  it("requires an https privacy policy address", () => {
    expect(() => check({ ...CITY, text: { ...CITY.text, privacy: "javascript:alert(1)" } }, CITY.id)).toThrow(/privacy/);
  });
});
