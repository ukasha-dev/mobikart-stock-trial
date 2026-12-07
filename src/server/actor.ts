import { cookies } from "next/headers";

/** No login (out of scope): staff pick who they are; it is recorded on every change they make. */
export const STAFF = ["Ayesha (Karachi)", "Bilal (Lahore)", "Sana (Operations)"] as const;
const COOKIE = "acting_as";

export async function currentStaff(): Promise<string> {
  const name = (await cookies()).get(COOKIE)?.value;
  return STAFF.find((s) => s === name) ?? STAFF[0];
}

export async function staffActor(): Promise<string> {
  return `staff:${await currentStaff()}`;
}

export async function setCurrentStaff(name: string) {
  if (!STAFF.includes(name as (typeof STAFF)[number])) throw new Error("Unknown staff member");
  (await cookies()).set(COOKIE, name, { httpOnly: true, sameSite: "lax", path: "/" });
}
