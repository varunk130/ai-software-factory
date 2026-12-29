# Renewal Risk Review

Flags risky renewals and drafts offers weekly. Built by the AI Software Factory. The company data inside is made up.

## Use it

```bash
claude --plugin-dir ./renewal-desk
```

Then type `/renewal-desk:start` and say what you need.

## What is inside

- Agent: Usage Reader. Finds falling product use.
- Agent: Ticket Reader. Finds unresolved problems and frustration.
- Agent: Invoice Reader. Finds unpaid and overdue invoices.
- Agent: Risk Judge. Weighs evidence and grades each renewal.
- Agent: Offer Writer. Drafts offers for customers at risk.
- Skill: Risk Scoring. Explains how to grade renewal risk.
- Skill: Offer Policy. Matches offers to risks and limits.
- Skill: Customer Writing. Sets tone and structure for messages.
- Connector: Customer Accounts. Holds renewals, invoices and offers.
- Connector: Product Usage. Shows how customers use the product.
- Connector: Support Desk. Holds tickets and sends customer messages.
- Guardrail: Discount Limit. Stops discounts above 15 percent.
- Guardrail: Send Approval. Holds every customer message for approval.
- Guardrail: Renewal Window. Keeps reviews to the next 90 days.
- App: Monday Renewals. Shows risks and offers awaiting approval.

To use real company systems, replace the connectors in `.mcp.json` with your own. Keep the tool names the same.
