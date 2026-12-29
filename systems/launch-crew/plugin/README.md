# Product Priorities

Picks and presents what to build next. Built by the AI Software Factory. The company data inside is made up.

## Use it

```bash
claude --plugin-dir ./launch-crew
```

Then type `/launch-crew:start` and say what you need.

## What is inside

- Agent: Feedback Reader. Groups the month's feedback into ideas.
- Agent: Roadmap Reader. Lists what is already planned.
- Agent: Revenue Sizer. Adds up revenue behind each idea.
- Agent: Idea Picker. Weighs evidence and chooses the top idea.
- Agent: Brief Writer. Writes and saves the product brief.
- Agent: Post Writer. Writes the launch post for approval.
- Skill: Idea Scoring. Explains how to size and rank ideas.
- Skill: Claim Rules. Defines banned date promises and medical claims.
- Skill: Brief Writing. Sets the structure for product briefs.
- Skill: Customer Writing. Sets tone and structure for messages.
- Connector: Customer Feedback. Opens tickets, sales calls and reviews.
- Connector: Sales Records. Looks up revenue by customer.
- Connector: Product Workspace. Holds roadmap, briefs and launch posts.
- Guardrail: Claim Check. Blocks date promises and medical claims.
- Guardrail: Roadmap Check. Blocks ideas already on the roadmap.
- Guardrail: Post Approval. Holds every post for a person.
- App: Priority Board. Shows ranked ideas, brief and post.

To use real company systems, replace the connectors in `.mcp.json` with your own. Keep the tool names the same.
