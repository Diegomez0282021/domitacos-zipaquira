import { describe, expect, it } from "vitest";
import { isWithinZipaquira } from "./zipaquiraLocation";

describe("isWithinZipaquira", () => {
  it("accepts a central Zipaquirá coordinate", () => {
    expect(isWithinZipaquira({ lat: 5.02208, lng: -74.00481 })).toBe(true);
  });

  it("rejects coordinates outside the delivery zone", () => {
    expect(isWithinZipaquira({ lat: 4.711, lng: -74.072 })).toBe(false);
    expect(isWithinZipaquira({ lat: 5.02208, lng: -73.7 })).toBe(false);
  });
});
