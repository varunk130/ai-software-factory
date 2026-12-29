const DAY_MS = 24 * 60 * 60 * 1000;

const daysBetween = (from, to) => Math.round((Date.parse(to) - Date.parse(from)) / DAY_MS);

const normalise = (value) => String(value).trim().toLowerCase();

const customerNames = (records) =>
  records.map((r) => `${r.customer_id} ${r.customer}`).join(", ");

function findCustomer(value, data) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`customer_id is required. Customers: ${customerNames(data.renewals)}`);
  }
  const wanted = normalise(value);
  const match = data.renewals.find(
    (r) => normalise(r.customer_id) === wanted || normalise(r.customer) === wanted
  );
  if (!match) {
    throw new Error(`No customer matches "${value}". Customers: ${customerNames(data.renewals)}`);
  }
  return match;
}

function requireText(value, name) {
  if (typeof value !== "string" || !value.trim()) {
    throw new Error(`${name} is required and must be non-empty text.`);
  }
  return value.trim();
}

export const tools = {
  list_renewals(input, data) {
    const daysAhead = input?.days_ahead;
    const filtered = daysAhead !== undefined && daysAhead !== null;
    if (filtered && (typeof daysAhead !== "number" || !Number.isFinite(daysAhead) || daysAhead < 0)) {
      throw new Error(`days_ahead must be a number of 0 or more, got ${JSON.stringify(daysAhead)}.`);
    }

    const renewals = data.renewals
      .map((r) => ({ ...r, days_until_renewal: daysBetween(data.today, r.renewal_date) }))
      .filter((r) => !filtered || (r.days_until_renewal >= 0 && r.days_until_renewal <= daysAhead))
      .sort((a, b) => a.days_until_renewal - b.days_until_renewal);

    if (renewals.length === 0) {
      const all = data.renewals.map((r) => `${r.customer_id} ${r.customer} (${r.renewal_date})`).join(", ");
      throw new Error(
        `No renewals due within ${filtered ? daysAhead : "any number of"} days of ${data.today}. Renewals on file: ${all}`
      );
    }

    return { today: data.today, currency: data.currency, renewals };
  },

  list_unpaid_invoices(input, data) {
    const wanted = input?.customer_id;
    const filtered = wanted !== undefined && wanted !== null && wanted !== "";
    const customer = filtered ? findCustomer(wanted, data) : null;
    const unpaid = data.invoices.filter((i) => i.status === "unpaid");

    const invoices = unpaid
      .filter((i) => !customer || i.customer_id === customer.customer_id)
      .map((i) => ({
        ...i,
        customer: data.renewals.find((r) => r.customer_id === i.customer_id)?.customer,
        days_overdue: Math.max(0, daysBetween(i.due_date, data.today)),
      }));

    if (invoices.length === 0) {
      const withUnpaid = data.renewals.filter((r) => unpaid.some((i) => i.customer_id === r.customer_id));
      const asked = customer ? `${customer.customer_id} ${customer.customer}` : "any customer";
      throw new Error(
        `No unpaid invoices for ${asked}. Customers with unpaid invoices: ${customerNames(withUnpaid) || "none"}`
      );
    }

    return { today: data.today, currency: data.currency, invoices };
  },

  save_offer(input, data) {
    const customer = findCustomer(input?.customer_id, data);
    const offerSummary = requireText(input.offer_summary, "offer_summary");
    const message = requireText(input.message, "message");
    const discount = input.discount_percent;
    if (typeof discount !== "number" || !Number.isFinite(discount) || discount < 0 || discount > 100) {
      throw new Error(`discount_percent must be a number from 0 to 100, got ${JSON.stringify(discount)}.`);
    }

    return {
      status: "done",
      offer: {
        customer_id: customer.customer_id,
        customer: customer.customer,
        offer_summary: offerSummary,
        discount_percent: discount,
        message,
        state: "draft for review",
      },
    };
  },
};
