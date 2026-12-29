export const tools = {
  get_account_revenue(input, data) {
    const wanted = String(input?.account_name ?? "").trim();
    const matches = data.accounts.filter(
      (a) => !wanted || a.account_name.toLowerCase() === wanted.toLowerCase()
    );

    if (matches.length === 0) {
      const names = data.accounts.map((a) => a.account_name).join(", ");
      throw new Error(`No account named "${wanted}". Accounts that exist: ${names}`);
    }

    return {
      currency: data.currency,
      notes: data.notes,
      accounts: matches.map((a) => ({
        ...a,
        revenue_behind_request: a.yearly_revenue + a.open_deal_revenue,
      })),
    };
  },
};
