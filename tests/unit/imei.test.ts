import { describe, expect, it } from "vitest";
import { imeiCheckDigit, isValidImei, normalizeImei } from "@/domain/imei";

describe("IMEI check digit (Luhn)", () => {
  // 490154203237518 is the textbook example IMEI; its check digit is 8.
  it("accepts a valid IMEI", () => {
    expect(isValidImei("490154203237518")).toBe(true);
  });

  it("computes the check digit from the first 14 digits", () => {
    expect(imeiCheckDigit("49015420323751")).toBe(8);
  });

  it("rejects a wrong check digit", () => {
    expect(isValidImei("490154203237517")).toBe(false);
  });

  it("rejects 14 or 16 digits", () => {
    expect(isValidImei("49015420323751")).toBe(false);
    expect(isValidImei("4901542032375180")).toBe(false);
  });

  it("rejects letters", () => {
    expect(isValidImei("49015420323751A")).toBe(false);
  });

  it("catches a swap of two neighbouring digits", () => {
    expect(isValidImei("940154203237518")).toBe(false);
  });
});

describe("normalizeImei", () => {
  it("strips spaces and dashes staff often paste in", () => {
    expect(normalizeImei(" 49-015420-323751-8 ")).toBe("490154203237518");
  });

  it("keeps letters so validation can reject them", () => {
    expect(normalizeImei("4901 5420 3237 51A")).toBe("49015420323751A");
  });
});
