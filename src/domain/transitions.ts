export const ORDER_STATUSES = ["placed", "packed", "shipped", "delivered", "cancelled", "returned"] as const;
export type OrderStatus = (typeof ORDER_STATUSES)[number];

/** The brief's order status table. The only place it is written down. */
export const ORDER_TRANSITIONS: Record<OrderStatus, readonly OrderStatus[]> = {
  placed: ["packed", "cancelled"],
  packed: ["shipped", "cancelled"],
  shipped: ["delivered", "returned"],
  delivered: ["returned"],
  cancelled: [],
  returned: [],
};

/** Orders in these statuses still own their phone. */
export const OPEN_ORDER_STATUSES = ["placed", "packed", "shipped"] as const satisfies readonly OrderStatus[];

export function canTransition(from: OrderStatus, to: OrderStatus): boolean {
  return ORDER_TRANSITIONS[from].includes(to);
}

export const PHONE_STATUSES = [
  "in_stock",
  "reserved",
  "packed",
  "shipped",
  "sold",
  "returned",
  "returned_to_supplier",
] as const;
export type PhoneStatus = (typeof PHONE_STATUSES)[number];

/** Phone statuses where the phone is physically on a warehouse shelf. */
export const ON_HAND_PHONE_STATUSES = ["in_stock", "reserved", "packed", "returned"] as const satisfies readonly PhoneStatus[];
