const DATE = /^\d{4}-\d{2}-\d{2}$/;

function readDate(input, name) {
  const value = input[name];
  if (value === undefined || value === null || value === "") return null;
  const text = String(value).trim();
  const parsed = new Date(`${text}T00:00:00Z`);
  if (!DATE.test(text) || Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== text) {
    throw new Error(`${name} must be a real date written as YYYY-MM-DD, but got "${value}".`);
  }
  return text;
}

function unique(records, field) {
  return [...new Set(records.map((r) => r[field]).filter(Boolean))].sort();
}

function search(kind, input, data) {
  const args = input || {};
  const start = readDate(args, "start_date");
  const end = readDate(args, "end_date");
  if (start && end && start > end) {
    throw new Error(`start_date ${start} is after end_date ${end}.`);
  }
  const keyword = String(args.keyword ?? "").trim();
  const needle = keyword.toLowerCase();

  const all = data[kind] || [];
  const matches = all.filter((record) => {
    if (start && record.date < start) return false;
    if (end && record.date > end) return false;
    if (!needle) return true;
    return Object.values(record).some(
      (value) => value !== null && String(value).toLowerCase().includes(needle)
    );
  });

  if (matches.length === 0) {
    const asked = `${kind} from ${start || "the beginning"} to ${end || "the latest date"}` +
      (keyword ? ` with keyword "${keyword}"` : "");
    const dates = all.map((r) => r.date).sort();
    const range = dates.length ? `${dates[0]} to ${dates[dates.length - 1]}` : "none";
    throw new Error(
      `No ${asked}. Dates available: ${range}. ` +
      `Topics: ${unique(all, "topic").join(", ") || "none"}. ` +
      `Customers: ${unique(all, "customer").join(", ") || "none"}.`
    );
  }

  return {
    count: matches.length,
    [kind]: matches.map((record) => ({ ...record })),
  };
}

export const tools = {
  search_tickets(input, data) {
    return search("tickets", input, data);
  },

  search_calls(input, data) {
    return search("calls", input, data);
  },

  search_reviews(input, data) {
    return search("reviews", input, data);
  },
};
