export const tools = {
  get_usage_trend(input, data) {
    const { customer_id, days_back } = input || {};
    const records = data.usage || [];
    const existing = records.map((r) => `${r.customer_id} (${r.customer})`).join(", ");

    const wanted = typeof customer_id === "string" ? customer_id.trim().toLowerCase() : "";
    if (!wanted) {
      throw new Error(`customer_id is required. Existing customers: ${existing}`);
    }
    if (typeof days_back !== "number" || !Number.isFinite(days_back) || days_back <= 0) {
      throw new Error(`days_back must be a positive number of days, got: ${JSON.stringify(days_back)}`);
    }

    const record = records.find((r) => r.customer_id.toLowerCase() === wanted);
    if (!record) {
      throw new Error(`No usage found for customer_id "${customer_id}". Existing customers: ${existing}`);
    }

    const dayMs = 24 * 60 * 60 * 1000;
    const cutoff = Date.parse(data.today) - days_back * dayMs;
    const all = [...record.points].sort((a, b) => a.week_starting.localeCompare(b.week_starting));
    const points = all.filter((p) => Date.parse(p.week_starting) >= cutoff);

    if (points.length === 0) {
      const weeks = all.map((p) => p.week_starting).join(", ");
      throw new Error(
        `No usage for ${record.customer_id} in the last ${days_back} days before ${data.today}. Weeks available: ${weeks || "none"}`
      );
    }

    return {
      ...record,
      today: data.today,
      days_back,
      // The earliest week on record, so a caller can tell when the window exceeds the history.
      history_starts: all[0].week_starting,
      points: points.map((p) => ({ ...p })),
    };
  },
};
