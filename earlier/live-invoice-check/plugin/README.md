# Invoice Check

Checks supplier invoices every Friday. Built by the AI Software Factory. The company data inside is made up.

## Use it

```bash
claude --plugin-dir ./yours-my87qxdi
```

Then type `/yours-my87qxdi:start` and say what you need.

## What is inside

- Agent: Invoice Reader. Collects unpaid invoices and their lines.
- Agent: Order Reader. Collects orders and agreed prices.
- Agent: Receipt Reader. Collects what the warehouse received.
- Agent: Match Checker. Compares records and judges each invoice.
- Agent: Invoice Marker. Marks invoices checked or on hold.
- Agent: Note Writer. Drafts supplier notes for approval.
- Skill: Matching Rules. Defines matches, mismatches and unclear cases.
- Skill: Record Copying. Explains exact copying and reporting missing records.
- Skill: Message Writing. Sets tone and structure for messages.
- Connector: Accounts. Holds supplier invoices and their status.
- Connector: Orders and Stock. Holds purchase orders and warehouse receipts.
- Connector: Supplier Mail. Sends approved notes to suppliers.
- Guardrail: Payment Block. Stops agents approving or paying invoices.
- Guardrail: Send Approval. Holds every note for a person.
- App: Friday Review. Shows mismatches and notes awaiting approval.

To use real company systems, replace the connectors in `.mcp.json` with your own. Keep the tool names the same.
