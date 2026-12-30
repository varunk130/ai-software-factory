# AI Software Factory

**Describe a piece of business work. Get a tested team of AI agents that does it.**

[![Check](https://github.com/varunk130/ai-software-factory/actions/workflows/check.yml/badge.svg)](https://github.com/varunk130/ai-software-factory/actions/workflows/check.yml) [![MIT license](https://img.shields.io/badge/license-MIT-7c5cf0)](LICENSE)

**[Open the live demo](https://varunk130.github.io/ai-software-factory/)** · [Sample projects](#sample-projects) · [How it works](#how-it-works) · [Run it](#run-it)

[![Four real orders drawn as ribbons through six stations. A thicker ribbon means more time](docs/overview.jpg)](https://varunk130.github.io/ai-software-factory/)

## TLDR

| | |
|---|---|
| **Problem** | Companies are running AI agents they don't fully trust. |
| **Why now** | Agents are live in 71% of large US companies, up from 40% in 2025. |
| **Opportunity** | Business spending on agent software is forecast at $383 billion in 2027. |
| **Solution** | A factory that writes the tests first, builds the agents, and ships only what passes a final exam the builders never see. |
| **Result** | 4 agent teams built and released, in 7 to 16 minutes each, for $1.94 to $5.48 of model use at list price. |
| **Status** | Working. The demo needs no account or key. No company uses it yet. |

Sources are in [The market](#the-market).

## Sample projects

Each one started as a few plain sentences. Open any of them to see the finished team at work.

| Project | The work | What the team delivers | |
|---|---|---|---|
| **Renewal Risk Review**<br>Go-to-market | Find customers likely to leave in the next 90 days | Risks with evidence, and offers waiting for approval. No discount above 15% | [Demo](https://varunk130.github.io/ai-software-factory/#/products/renewal-desk) · [Files](systems/renewal-desk) |
| **Product Priorities**<br>Product | Turn tickets, sales calls and reviews into what to build next | Ideas ranked by revenue, a product brief and a launch post | [Demo](https://varunk130.github.io/ai-software-factory/#/products/launch-crew) · [Files](systems/launch-crew) |
| **Partner Application Desk**<br>Partnerships | Review companies applying to sell on a marketplace | Accept, negotiate or decline, a revenue share and a drafted reply | [Demo](https://varunk130.github.io/ai-software-factory/#/products/partner-desk) · [Files](systems/partner-desk) |
| **Invoice Check**<br>Finance | Match supplier invoices to orders and deliveries | Mismatches, and notes to suppliers waiting for approval | [Demo](https://varunk130.github.io/ai-software-factory/#/products/invoice-check) · [Files](systems/invoice-check) |
| **Tool Budget**<br>Web app | Track what teams spend on AI tools | A working app, from the factory's first version | [Demo](https://varunk130.github.io/ai-software-factory/#/library/app) · [Files](app-line) |

[![Renewal Risk Review at work: what each agent did on the left, the renewals at risk and the evidence on the right](docs/product.jpg)](https://varunk130.github.io/ai-software-factory/#/products/renewal-desk)

*Renewal Risk Review at work. Each agent's steps are on the left, with the guardrail that stopped an offer. The result a person reviews is on the right.*

The companies and their data are made up. The builds are real recordings from December 28, 2026.

## How it works

Every order goes through six stations. It moves on only when its check passes.

| Station | What happens | To pass |
|---|---|---|
| **1. Order** | Someone describes the work in plain words | Plain words are enough |
| **2. Plan** | An architect designs the agents, their tools and their limits | Every action that changes something has a guardrail |
| **3. Tests** | A tester invents company data with traps in it, and writes the tests. The makers never see them | The makers never see the tests |
| **4. Build** | Each part gets its own maker, and they all work at the same time | Every part passes its own tests |
| **5. Check** | The team does two practice jobs. A fixer traces each failure to its cause and repairs it | Both jobs pass, with two repairs at most |
| **6. Ship** | The team takes a final exam that the fixer has never seen | The exam passes |

[![The factory floor: four orders, and how each one went at six stations](docs/factory.jpg)](https://varunk130.github.io/ai-software-factory/#/factory)

## What comes out

Every build is a [plugin](https://code.claude.com/docs/en/plugins) with five kinds of parts:

| Part | What it does |
|---|---|
| **Agents** | A lead and its specialists, each with its own model and a short list of tools |
| **Skills** | Know-how that agents share, and that later builds can reuse |
| **Connectors** | Links to company systems, built on the open Model Context Protocol (MCP) |
| **Guardrails** | Code that stops a tool call that breaks a rule, whatever the agent decides |
| **App** | A screen where a person reads the result and approves what goes out |

## Results

| Project | First practice | Repairs | Final exam | Time | Model use at list price |
|---|---|---|---|---|---|
| Renewal Risk Review | 10 of 12 | 1 | 6 of 6 | 14 min 44 s | $4.03 |
| Product Priorities | 11 of 12 | 1 | 6 of 6 | 10 min 3 s | $3.48 |
| Partner Application Desk | 7 of 12 | 1 | 6 of 6 | 15 min 50 s | $5.48 |
| Invoice Check | 11 of 11 | 0 | 6 of 6 | 7 min 22 s | $1.94 |

Invoice Check was a live order typed into the demo, and the only one to pass first time. It was also built last, so it started with skills and lessons from the others. One build can't show that this is why. I renamed its folder and filled in its team name after the build.

## What went wrong

- **Three of four teams failed part of their first practice.** The renewals team read "no unpaid invoices" as a failed lookup and marked healthy customers as risky. One repair fixed it. The lesson, that a clear "none found" is a result, was given to later builds.
- **A guardrail was too strict.** In the [first launch build](earlier/launch-crew-1), a rule against promising dates stopped a product brief because it quoted the date of an old support ticket. The team held the brief for a person and didn't try to get around the rule.
- **The first results were too long to read.** I limited each field to 20 words and rebuilt the launch team. The earlier build is still here.
- **One of my own checks was wrong.** It read text as the number zero, so "at most 15" could pass with no number at all. A test now covers it.
- **Guardrails reached too far.** With two plugins installed, one plugin's rules could also act on the other's connectors. That is fixed, and there is a test for it.
- **An idea I dropped: letting the fixer retry the final exam.** More systems would ship, but the exam would become another practice job.

## Limits

- A handful of builds shows how the factory works. It doesn't show how often it succeeds.
- Each version of a team did each job once. Agents can answer the same question differently next time.
- Claude models write the tests, the agents and the repairs, so they can share a blind spot.
- The connectors hold made-up data. Nothing here has been connected to a real company system.
- I haven't compared these teams with a single agent, or with a team that a person set up.
- New systems can be built only on a Mac, because that is where the sandbox for new code runs. [SECURITY.md](SECURITY.md) says what it stops and what it doesn't.

## The market

Every figure was published in 2026.

| Finding | Source |
|---|---|
| 70% of US leaders whose companies are at least piloting agents don't feel they can trust and govern them. Only 5% call their processes highly prepared | [Deloitte, August](https://www.deloitte.com/us/en/about/press-room/deloitte-survey-examines-ai-readiness-agentic-ai-success), 501 leaders |
| Agents are live in 71% of large US companies, up from 40% in 2025 | [Zapier, September](https://zapier.com/blog/ai-agents-survey/), 513 managers and executives |
| 33% call security and compliance their top blocker, up from 16%. Only 12% are very confident they would notice an agent getting worse | [LangChain, December](https://langchain.com/state-of-agent-engineering), 1,106 people |
| Use of multi-agent systems grew 327% in under four months, or about 4.3 times | [Databricks, January](https://www.databricks.com/resources/ebook/state-of-ai-agents), its own customers |
| Companies that use evaluation tools put nearly six times more AI into production. This is a link, not proof of cause | [Databricks, January](https://www.databricks.com/blog/enterprise-ai-agent-trends-top-use-cases-governance-evaluations-and-more), its own customers |
| Business spending on agent software is forecast at $383 billion in 2027 and $1.08 trillion in 2030. Nearly all of it is agents built into other software | Gartner, October, [reported by Software Strategies](https://softwarestrategiesblog.com/2026/12/07/roundup-agentic-ai-forecasts-market-estimates-2027/). I haven't seen the original |

## Run it

You need a Mac, [Node.js](https://nodejs.org) 24.2 or newer and [Claude Code](https://claude.com/claude-code), signed in.

```bash
git clone https://github.com/varunk130/ai-software-factory
cd ai-software-factory
npm install
npm start
```

Open the address it prints and choose **Factory**, then **New order**. The recorded builds took 7 to 16 minutes. A build stops once its model use passes $12 at list price.

| Command | What it does |
|---|---|
| `npm run factory -- renewal-desk` | Runs a saved request in the terminal |
| `npm run factory -- --run renewal-desk "Which renewals in January worry you?"` | Gives a finished team a new job |
| `npm run verify` | Repeats every part test and rescores every recorded job. Needs no model |
| `npm test` | Tests the factory and the demo |

To use a finished team in Claude Code:

```
/plugin marketplace add varunk130/ai-software-factory
/plugin install renewal-desk@ai-software-factory
```

## Ideas I borrowed

| Idea | From |
|---|---|
| Tests kept away from the builders, and stand-ins for company systems | [StrongDM's software factory](https://factory.strongdm.ai/) |
| Small tool lists, and a limit on repair attempts | [Stripe's Minions](https://stripe.dev/blog/minions-stripes-one-shot-end-to-end-coding-agents) |
| Lessons and skills that carry over to the next job | [OpenAI's Symphony](https://github.com/openai/symphony) |

Most software factories I found turn tickets into code changes. This one builds agent teams for business work.

## What is in here

| Folder | Contents |
|---|---|
| [factory](factory) | The factory: makers, tests, repair loop, live server |
| [systems](systems) | The finished systems with every event, test and run |
| [earlier](earlier) | The first launch build, which I replaced |
| [app-line](app-line) | The first version of this factory, which builds a single web app. It made the Tool Budget app in the demo |
| [demo](demo) | The website |

[MIT license](LICENSE)
