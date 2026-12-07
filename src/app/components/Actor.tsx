/** "staff:Ayesha (Karachi)" → "Ayesha (Karachi)"; "customer:Zara Khan" → "Zara Khan (customer)". */
export function actorName(actor: string): string {
  if (actor.startsWith("staff:")) return actor.slice(6);
  if (actor.startsWith("customer:")) return `${actor.slice(9)} (customer)`;
  return actor;
}
