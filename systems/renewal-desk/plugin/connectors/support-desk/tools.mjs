const DAY_MS = 24 * 60 * 60 * 1000;

function customersIn(data) {
  const byId = new Map();
  for (const t of data.tickets) byId.set(t.customer_id, t.customer);
  return byId;
}

function findCustomer(customerId, data) {
  if (typeof customerId !== "string" || customerId.trim() === "") {
    throw new Error("customer_id is required and must be a non-empty string.");
  }
  const wanted = customerId.trim().toLowerCase();
  const customers = customersIn(data);
  for (const [id, name] of customers) {
    if (id.toLowerCase() === wanted) return { customer_id: id, customer: name };
  }
  const known = [...customers].map(([id, name]) => `${id} (${name})`).join(", ");
  throw new Error(`No customer with customer_id "${customerId}". Customers that exist: ${known}.`);
}

export const tools = {
  // Returns tickets that were open at any time in the last `days_back` days,
  // so an old ticket that is still unresolved is never hidden.
  list_tickets(input, data) {
    const { customer_id, customer } = findCustomer(input.customer_id, data);
    const all = data.tickets.filter((t) => t.customer_id === customer_id);

    const daysBack = input.days_back;
    let tickets = all;
    if (daysBack !== undefined && daysBack !== null) {
      if (typeof daysBack !== "number" || !Number.isFinite(daysBack) || daysBack < 0) {
        throw new Error("days_back must be a number of 0 or more.");
      }
      const cutoff = Date.parse(data.today) - daysBack * DAY_MS;
      tickets = all.filter((t) => !t.closed || Date.parse(t.closed) >= cutoff);
    }

    if (tickets.length === 0) {
      const known = [...customersIn(data)].map(([id, name]) => `${id} (${name})`).join(", ");
      throw new Error(
        `No tickets for ${customer_id} (${customer}) in the last ${daysBack} days. ` +
          `This customer has ${all.length} older ticket(s); use a larger days_back. Customers that exist: ${known}.`
      );
    }

    return { customer_id, customer, tickets: tickets.map((t) => ({ ...t })) };
  },

  send_offer(input, data) {
    const { customer_id, customer } = findCustomer(input.customer_id, data);
    const { discount_percent, message } = input;

    if (
      typeof discount_percent !== "number" ||
      !Number.isFinite(discount_percent) ||
      discount_percent < 0 ||
      discount_percent > 100
    ) {
      throw new Error("discount_percent is required and must be a number from 0 to 100. Use 0 when there is none.");
    }
    if (typeof message !== "string" || message.trim() === "") {
      throw new Error("message is required and must be a non-empty string.");
    }

    return { status: "done", customer_id, customer, discount_percent, message };
  },
};
