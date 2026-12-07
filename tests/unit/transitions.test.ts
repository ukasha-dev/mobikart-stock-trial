import { describe, expect, it } from "vitest";
import { ORDER_STATUSES, ORDER_TRANSITIONS, canTransition, type OrderStatus } from "@/domain/transitions";

describe("order status table (exactly the brief's table)", () => {
  const expected: Record<OrderStatus, OrderStatus[]> = {
    placed: ["packed", "cancelled"],
    packed: ["shipped", "cancelled"],
    shipped: ["delivered", "returned"],
    delivered: ["returned"],
    cancelled: [],
    returned: [],
  };

  it("matches the brief", () => {
    expect(ORDER_TRANSITIONS).toEqual(expected);
  });

  it("allows only listed moves, for every pair of statuses", () => {
    for (const from of ORDER_STATUSES) {
      for (const to of ORDER_STATUSES) {
        expect(canTransition(from, to)).toBe(expected[from].includes(to));
      }
    }
  });
});
