const norm = (value) => String(value ?? "").trim().toLowerCase();

const unique = (values) => [...new Set(values)];

function requireCategory(input) {
  const category = input?.category;
  if (typeof category !== "string" || !category.trim()) {
    throw new Error("category is required and must be a non-empty string.");
  }
  return category.trim();
}

function knownCategories(data) {
  return unique([
    ...data.category_sales.map((c) => c.category),
    ...data.partners.map((p) => p.category),
  ]);
}

export const tools = {
  find_similar_partners(input, data) {
    const category = requireCategory(input);
    const size = norm(input.company_size);

    const inCategory = data.partners.filter((p) => norm(p.category) === norm(category));
    if (inCategory.length === 0) {
      const withPartners = unique(data.partners.map((p) => p.category));
      throw new Error(
        `No partners found for category "${category}". Categories with partners: ${withPartners.join(", ")}.`
      );
    }

    const matches = size ? inCategory.filter((p) => norm(p.company_size) === size) : inCategory;
    if (matches.length === 0) {
      const sizes = unique(inCategory.map((p) => p.company_size));
      throw new Error(
        `No partners found for category "${category}" with company size "${input.company_size}". ` +
          `Sizes in this category: ${sizes.join(", ")}.`
      );
    }

    return {
      as_of: data.as_of,
      currency: data.currency,
      sales_period: data.sales_period,
      partners: matches.map((p) => ({ ...p })),
    };
  },

  read_category_sales(input, data) {
    const category = requireCategory(input);
    const months = input.months;
    if (months !== undefined && months !== null && (!Number.isInteger(months) || months < 1)) {
      throw new Error(`months must be a whole number of 1 or more, got "${months}".`);
    }

    const record = data.category_sales.find((c) => norm(c.category) === norm(category));
    if (!record) {
      throw new Error(
        `No sales found for category "${category}". Known categories: ${knownCategories(data).join(", ")}.`
      );
    }

    const all = Object.entries(record.monthly_sales).sort(([a], [b]) => a.localeCompare(b));
    const selected = months ? all.slice(-months) : all;

    return {
      ...record,
      as_of: data.as_of,
      currency: data.currency,
      months_included: selected.length,
      months_available: all.length,
      from_month: selected[0]?.[0] ?? null,
      to_month: selected[selected.length - 1]?.[0] ?? null,
      monthly_sales: Object.fromEntries(selected),
      total_sales: selected.reduce((sum, [, amount]) => sum + amount, 0),
    };
  },
};
