function requireText(input, field) {
  const value = input?.[field];
  if (typeof value !== "string" || value.trim() === "") {
    throw new Error(`send_note needs "${field}" as a non-empty string.`);
  }
  return value;
}

export const tools = {
  send_note(input, data) {
    const toAddress = requireText(input, "to_address").trim();
    const invoiceNumber = requireText(input, "invoice_number").trim();
    const subject = requireText(input, "subject").trim();
    const body = requireText(input, "body");

    const contacts = data.contacts ?? [];
    const contact = contacts.find(
      (c) => c.address.toLowerCase() === toAddress.toLowerCase()
    );
    if (!contact) {
      const known = contacts.map((c) => `${c.address} (${c.supplier})`).join(", ");
      throw new Error(
        `No supplier contact has the address "${toAddress}". Known addresses: ${known || "none"}.`
      );
    }

    return {
      status: "done",
      to_address: contact.address,
      supplier_id: contact.supplier_id,
      supplier: contact.supplier,
      contact_name: contact.contact_name,
      invoice_number: invoiceNumber,
      subject,
      body,
    };
  },
};
