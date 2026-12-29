const SETTABLE = ["checked", "on_hold"];

const norm = (value) => String(value ?? "").trim().toLowerCase();
const given = (value) => value !== undefined && value !== null && String(value).trim() !== "";
const unique = (values) => [...new Set(values.filter(Boolean))].join(", ");
const copy = (invoice, data) => ({
  ...invoice,
  currency: data.currency,
  lines: invoice.lines.map((line) => ({ ...line })),
});

function required(input, name) {
  if (!given(input?.[name])) throw new Error(`Missing required input: ${name}`);
  return String(input[name]).trim();
}

function findInvoice(input, data) {
  const number = required(input, "invoice_number");
  const supplierId = required(input, "supplier_id");
  const invoice = data.invoices.find(
    (i) => norm(i.invoice_number) === norm(number) && norm(i.supplier_id) === norm(supplierId)
  );
  if (!invoice) {
    const existing = data.invoices
      .map((i) => `${i.invoice_number} (${i.supplier_id}, ${i.supplier})`)
      .join("; ");
    throw new Error(`No invoice ${number} from supplier ${supplierId}. Invoices that exist: ${existing}`);
  }
  return invoice;
}

export const tools = {
  list_invoices(input, data) {
    const { received_since, status, order_number } = input ?? {};
    let matches = data.invoices;
    const asked = [];

    if (given(received_since)) {
      const since = String(received_since).trim();
      const parsed = new Date(`${since}T00:00:00Z`);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(since) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== since) {
        throw new Error(`received_since must be a real date as YYYY-MM-DD, got "${since}"`);
      }
      matches = matches.filter((i) => i.received_date >= since);
      asked.push(`received_since=${since}`);
    }
    if (given(status)) {
      matches = matches.filter((i) => norm(i.status) === norm(status));
      asked.push(`status=${status}`);
    }
    if (given(order_number)) {
      matches = matches.filter((i) => norm(i.order_number) === norm(order_number));
      asked.push(`order_number=${order_number}`);
    }

    if (matches.length === 0) {
      const all = data.invoices;
      throw new Error(
        `No invoices match ${asked.join(", ") || "the request"}. ` +
          `Statuses that exist: ${unique(all.map((i) => i.status))}. ` +
          `Orders that exist: ${unique(all.map((i) => i.order_number))}. ` +
          `Latest received date: ${all.map((i) => i.received_date).sort().pop() ?? "none"}.`
      );
    }

    return {
      as_of: data.as_of,
      currency: data.currency,
      count: matches.length,
      invoices: matches.map((i) => copy(i, data)),
    };
  },

  get_invoice(input, data) {
    return { as_of: data.as_of, invoice: copy(findInvoice(input, data), data) };
  },

  set_invoice_status(input, data) {
    const invoice = findInvoice(input, data);
    const newStatus = norm(required(input, "status"));
    if (!SETTABLE.includes(newStatus)) {
      throw new Error(`Status "${input.status}" is not allowed. Allowed statuses: ${SETTABLE.join(", ")}`);
    }
    const reason = required(input, "reason");

    return {
      status: "done",
      invoice_number: invoice.invoice_number,
      supplier_id: invoice.supplier_id,
      supplier: invoice.supplier,
      previous_status: invoice.status,
      invoice_status: newStatus,
      reason,
    };
  },
};
