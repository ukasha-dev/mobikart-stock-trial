/** Remove the spaces and dashes people type or paste around IMEIs. Letters are kept so they fail validation. */
export function normalizeImei(raw: string): string {
  return raw.replace(/[\s-]/g, "");
}

/**
 * Luhn check digit for the first 14 digits of an IMEI.
 * From the right, every second digit (starting with the rightmost of the 14) is doubled;
 * digits of the doubled value are summed. The check digit tops the total up to a multiple of 10.
 */
export function imeiCheckDigit(first14: string): number {
  let sum = 0;
  for (let i = 0; i < 14; i++) {
    let d = Number(first14[13 - i]);
    if (i % 2 === 0) {
      d *= 2;
      if (d > 9) d -= 9;
    }
    sum += d;
  }
  return (10 - (sum % 10)) % 10;
}

export function isValidImei(imei: string): boolean {
  if (!/^\d{15}$/.test(imei)) return false;
  return imeiCheckDigit(imei.slice(0, 14)) === Number(imei[14]);
}
