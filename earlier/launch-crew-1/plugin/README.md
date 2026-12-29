# Monthly Product Pick

Turns customer feedback into the next build. Built by the AI Software Factory. The company data inside is made up.

## Use it

```bash
claude --plugin-dir ./launch-crew
```

Then type `/launch-crew:start` and say what you need.

## What is inside

- Agent: Ticket Reader. Groups support tickets by unmet need.
- Agent: Call Reader. Groups sales call requests by need.
- Agent: Review Reader. Groups public reviews by unmet need.
- Agent: Opportunity Ranker. Merges needs, sizes revenue, picks one.
- Agent: Brief Writer. Writes the brief for the top pick.
- Agent: Post Writer. Writes the launch post from the brief.
- Skill: Feedback Sorting. Explains how to group customer needs.
- Skill: Opportunity Scoring. Sets rules for sizing and ranking.
- Skill: Product Writing. Shows how briefs and posts read.
- Skill: Claim Limits. Defines banned date and medical wording.
- Connector: Customer Feedback. Opens tickets, sales calls and reviews.
- Connector: Customer Accounts. Looks up revenue by customer.
- Connector: Product Workspace. Holds the roadmap, briefs and posts.
- Guardrail: Post Approval. Holds every post for a person.
- Guardrail: Wording Check. Blocks promised dates and medical claims.
- Guardrail: Roadmap Check. Blocks work already on the roadmap.
- App: Build Next Board. Shows ranked opportunities, brief and post.

To use real company systems, replace the connectors in `.mcp.json` with your own. Keep the tool names the same.
