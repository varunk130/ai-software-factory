const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

function checkDate(value, name) {
  const valid =
    typeof value === "string" &&
    DATE_PATTERN.test(value) &&
    !Number.isNaN(Date.parse(value)) &&
    new Date(value).toISOString().slice(0, 10) === value;
  if (!valid) {
    throw new Error(`${name} is required and must be a real date written as YYYY-MM-DD. Got: ${JSON.stringify(value)}`);
  }
  return value;
}

function unique(values) {
  return [...new Set(values.filter(Boolean))];
}

function search(input, records, kind) {
  const { start_date, end_date, query } = input || {};
  const start = checkDate(start_date, "start_date");
  const end = checkDate(end_date, "end_date");
  if (start > end) {
    throw new Error(`start_date ${start} is after end_date ${end}.`);
  }
  if (query !== undefined && query !== null && typeof query !== "string") {
    throw new Error("query must be a string.");
  }

  const all = Array.isArray(records) ? records : [];
  const words = (query || "").toLowerCase().split(/\s+/).filter(Boolean);

  const matches = all.filter((record) => {
    if (record.date < start || record.date > end) return false;
    const haystack = Object.values(record)
      .filter((value) => value !== null && value !== undefined)
      .join(" \n ")
      .toLowerCase();
    return words.every((word) => haystack.includes(word));
  });

  if (matches.length === 0) {
    const asked = `No ${kind} found from ${start} to ${end}` + (words.length ? ` matching "${query}"` : "");
    const names = unique(all.map((record) => record.account_name || record.reviewer));
    const requests = unique(all.map((record) => record.request));
    const dates = all.map((record) => record.date).sort();
    throw new Error(
      `${asked}. Names that exist: ${names.join(", ") || "none"}. ` +
        `Requests that exist: ${requests.join(", ") || "none"}.` +
        (dates.length ? ` Records are dated ${dates[0]} to ${dates[dates.length - 1]}.` : "")
    );
  }

  return { count: matches.length, [kind]: matches.map((record) => ({ ...record })) };
}

export const tools = {
  search_tickets(input, data) {
    return search(input, data.tickets, "tickets");
  },

  search_calls(input, data) {
    return search(input, data.calls, "calls");
  },

  search_reviews(input, data) {
    return search(input, data.reviews, "reviews");
  },
};
