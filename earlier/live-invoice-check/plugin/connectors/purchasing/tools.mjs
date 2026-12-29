const norm = (value) => String(value ?? "").trim().toLowerCase();

const given = (value) => value !== undefined && value !== null && String(value).trim() !== "";

const unique = (values) => [...new Set(values.filter(Boolean))].sort();

const copy = (value) => JSON.parse(JSON.stringify(value));

function checkDate(value, name) {
  const text = String(value).trim();
  const time = Date.parse(`${text}T00:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text) || Number.isNaN(time) || new Date(time).toISOString().slice(0, 10) !== text) {
    throw new Error(`${name} must be a real date as YYYY-MM-DD, got "${value}".`);
  }
  return text;
}

export const tools = {
  list_orders(input, data) {
    const { status, updated_since } = input ?? {};
    const since = given(updated_since) ? checkDate(updated_since, "updated_since") : null;
    const orders = data.orders.filter(
      (order) =>
        (!given(status) || norm(order.status) === norm(status)) &&
        (!since || order.updated_date >= since)
    );
    if (orders.length === 0) {
      const asked = [
        given(status) ? `status "${status}"` : null,
        since ? `updated since ${since}` : null,
      ].filter(Boolean).join(" and ");
      throw new Error(
        `No purchase orders found${asked ? ` with ${asked}` : ""}. ` +
          `Statuses that exist: ${unique(data.orders.map((o) => o.status)).join(", ")}. ` +
          `Order numbers that exist: ${unique(data.orders.map((o) => o.order_number)).join(", ")}.`
      );
    }
    return { as_of: data.as_of, currency: data.currency, orders: copy(orders) };
  },

  get_order(input, data) {
    const { order_number } = input ?? {};
    const existing = unique(data.orders.map((o) => o.order_number)).join(", ");
    if (!given(order_number)) {
      throw new Error(`order_number is required. Order numbers that exist: ${existing}.`);
    }
    const order = data.orders.find((o) => norm(o.order_number) === norm(order_number));
    if (!order) {
      throw new Error(`No purchase order "${order_number}". Order numbers that exist: ${existing}.`);
    }
    return { as_of: data.as_of, currency: data.currency, order: copy(order) };
  },

  list_receipts(input, data) {
    const { received_since, order_number } = input ?? {};
    const since = given(received_since) ? checkDate(received_since, "received_since") : null;
    const receipts = data.receipts.filter(
      (receipt) =>
        (!given(order_number) || norm(receipt.order_number) === norm(order_number)) &&
        (!since || receipt.received_date >= since)
    );
    if (receipts.length === 0) {
      const asked = [
        given(order_number) ? `for order "${order_number}"` : null,
        since ? `received since ${since}` : null,
      ].filter(Boolean).join(" ");
      const known = given(order_number) && data.orders.some((o) => norm(o.order_number) === norm(order_number));
      throw new Error(
        `No receipts found${asked ? ` ${asked}` : ""}.` +
          (known ? " The order exists, but no receipt matches." : "") +
          ` Order numbers with receipts: ${unique(data.receipts.map((r) => r.order_number)).join(", ")}.` +
          ` Order numbers that exist: ${unique(data.orders.map((o) => o.order_number)).join(", ")}.`
      );
    }
    return { as_of: data.as_of, receipts: copy(receipts) };
  },
};
