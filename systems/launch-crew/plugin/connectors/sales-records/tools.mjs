export const tools = {
  get_account_revenue(input, data) {
    const wanted = String(input?.account_name ?? "").trim();
    const accounts = data.accounts.filter(
      (a) => !wanted || a.account_name.toLowerCase() === wanted.toLowerCase()
    );

    if (accounts.length === 0) {
      const names = data.accounts.map((a) => a.account_name).join(", ");
      throw new Error(`No account named "${wanted}". Accounts that exist: ${names || "none"}.`);
    }

    return {
      currency: data.currency,
      accounts: accounts.map((a) => ({
        ...a,
        deals: a.deals.map((d) => ({ ...d })),
      })),
    };
  },
};
