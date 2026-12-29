# Partner Application Desk

Reviews seller applications and drafts replies. Built by the AI Software Factory. The company data inside is made up.

## Use it

```bash
claude --plugin-dir ./partner-desk
```

Then type `/partner-desk:start` and say what you need.

## What is inside

- Agent: Security Reviewer. Grades each applicant's security answers.
- Agent: Contract Reviewer. Sorts contract changes and alerts Legal.
- Agent: Revenue Analyst. Estimates what each applicant would earn us.
- Agent: Deal Lead. Weighs findings, recommends verdict and share.
- Agent: Reply Writer. Drafts replies and holds them for approval.
- Skill: Security Grading. Explains how to grade security answers.
- Skill: Contract Rules. Defines acceptable changes and liability wording.
- Skill: Deal Terms. Sets earnings, share and verdict rules.
- Skill: Reply Writing. Sets tone and structure for replies.
- Connector: Application Records. Holds applications, answers and decisions.
- Connector: Marketplace Sales. Holds past partner sales and shares.
- Connector: Messages. Sends partner replies and Legal requests.
- Guardrail: Share Floor. Blocks any share below 20%.
- Guardrail: Legal Gate. Keeps liability decisions with Legal.
- Guardrail: Reply Approval. Holds every reply for a person.
- App: Application Review. Shows recommendations, evidence and waiting replies.

To use real company systems, replace the connectors in `.mcp.json` with your own. Keep the tool names the same.
