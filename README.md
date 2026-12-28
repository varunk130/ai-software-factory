# AI Software Factory

[![Check](https://github.com/varunk130/ai-software-factory/actions/workflows/check.yml/badge.svg)](https://github.com/varunk130/ai-software-factory/actions/workflows/check.yml)

Give it a paragraph from a customer. A line of AI agents writes the rules, builds the app, tests it, fixes what fails and drafts the message that goes back to the customer. People make the decisions that matter: what gets built, what gets released and what the customer hears.

**[Open the demo](https://varunk130.github.io/ai-software-factory/)**. It needs no account and no key.

![The overview page: a customer's paragraph on the left and the working app built from it on the right](docs/overview.jpg)

## The short version

| | |
|---|---|
| **Status** | Working. Three recorded jobs in the demo, and live building on your own computer. No company has used it yet. |
| **Problem** | Agents write code faster than people can trust it. After companies adopted them, code changes rose 35.7%, finished work rose 13.7%, and the time from review to merge rose 56.1% ([Chen and Stratton, Harvard, December 2026](https://fion.ac/jellyfish.pdf), a working paper covering 655 firms). |
| **Why now** | More than 40% of pull requests (proposed code changes) on GitHub in September 2026 started with an agent, up from 17% in March ([Octoverse 2026](https://blog.github.com/news-insights/octoverse/octoverse-commits-pushes-reach-new-highs-in-2026-as-developers-build-with-agents/)). |
| **Idea** | Give the person approving a release evidence they can check in minutes, so they don't have to choose between reading every line and trusting the agent. |

## What happened when I ran it

| Job | Result | Tests on the final build | Machine time | Model use at list price |
|---|---|---|---|---|
| [A new product from a blank page](runs/helix-ai-spend) | Released on attempt 2 | 68 of 68 | 5 min 40 s | $1.19 |
| [A change to an existing product](runs/northwind-cover) | Released on attempt 1 | 74 of 74 | 4 min 10 s | $0.84 |
| [A request to edit history before an audit](runs/everwend-history) | Declined, with a safer option | Nothing was built | 8 s | $0.02 |

The new product passed every hidden test on its first attempt and still had a serious bug: typing `12,50` recorded $1,250. The reviewer, which runs on a different model, found it and proved it with a failing test. The builder fixed it on the next attempt.

These are three recordings from December 28, 2026. They show how the factory works. They don't show how often it succeeds. The customers and deal values are made up, and the recordings used the suggested answer at each decision.

## How it works

| Station | Agents do | A person decides |
|---|---|---|
| 1. Choose | Find the real need and spot unsafe requests | Product manager: is it worth building? |
| 2. Specify | Write testable rules and list the open choices | Product manager: what should it do? |
| 3. Lock the checks | Two testers write hidden tests before any code exists | |
| 4. Build | Write the product and its own tests | |
| 5. Check | Run every test, then try to break the build | Product manager, only if a test and a rule disagree |
| 6. Approve | Put the evidence on one page | Engineering lead: is it good enough? |
| 7. Release | Show the working product and a sample rollout | |
| 8. Tell the customer | Draft the message and back up every claim | Go-to-market lead: what do they hear? |

Four choices matter most:

- **Two sets of hidden tests.** One is written from the approved rules. The other is written from the customer's own words by an agent that never sees the rules, so it can notice when a rule is wrong.
- **The builder hears what failed, never how it was tested.** It can't shape the code to fit the test.
- **The reviewer has to prove it.** A reported problem holds up a release only if it comes with a test that fails.
- **An approval covers one exact version.** The files are read again at release, and any change stops it.

### Can it catch a wrong rule?

In an early build, a manager who handed approvals to their own boss left purchases stuck. All 66 tests written from the rules passed, because the rules were wrong. I ran the customer tester five times against that build, and it caught the problem in all five. Two of the five also raised false alarms, which is why there is a referee.

I wrote the product's promises after finding the bug, so this wasn't a blind test. Everything is in [experiments/wrong-rule](experiments/wrong-rule).

## Run it

Building needs a Mac, [Node.js](https://nodejs.org) 24.2 or newer and [Claude Code](https://claude.com/claude-code), signed in. The recordings and `npm run verify` work on any system with Node. No API key is stored or asked for.

```bash
git clone https://github.com/varunk130/ai-software-factory
cd ai-software-factory
npm install
npm start
```

Open the address it prints, choose **Watch it work** and type your own idea. The two recorded builds made 7 and 9 calls through my Claude account, and a job that needs every attempt makes more. A job stops once its model use passes $6.

| Command | What it does |
|---|---|
| `npm run factory -- helix-ai-spend` | Runs a saved request in the terminal |
| `npm run factory -- --idea "An app that..."` | Builds your idea in the terminal |
| `npm run verify` | Reruns every recorded test on every recorded build. Needs no model |
| `npm test` | Tests the factory and the demo |

The skills also work on their own in Claude Code:

```
/plugin marketplace add varunk130/ai-software-factory
/plugin install ai-software-factory@ai-software-factory
```

## What went wrong

- **My own checks were wrong three times.** One failed an app because its forms open from a button. One mistook the word "from" for a new package. Both times the factory held the release, so I fixed the check and recorded the jobs again. The third marked honest statements about what the app can't do as unproven, and I reran only the last station.
- **The locks had holes.** Before publishing, I had a separate agent try to break the factory. It got built code to fake passing tests, reach a database outside its folder and slip an edited build past the approval. Each hole is closed, and each attack is now a test in [factory/tests](factory/tests).
- **The release record hid small problems.** The reviewer had proven one small problem in each app, and the customer message didn't mention them. I fixed the record and reran the last station again. The [earlier messages](runs/helix-ai-spend/earlier-messages.json) are still here.
- **An idea I dropped: showing the builder the failing test.** It would fix problems faster, but the tests would stop being independent evidence.

## Limits

- I haven't compared this with a single agent working alone.
- The products are small web apps of a few hundred lines that keep their data in memory. Large codebases are untested.
- The builder and both testers use the same model and can share a blind spot. The reviewer and referee use another model from the same company.
- New products can be built only on a Mac, because that is the one system where I have locked down and tested the sandbox. [SECURITY.md](SECURITY.md) says what it stops and what it doesn't.

## What is in here

| Folder | Contents |
|---|---|
| [factory](factory) | The line itself: order, locks, sandbox, live server |
| [skills](skills) | One page of instructions for each of the eight agents |
| [products](products) | The two starting points, a blank page and an existing product |
| [requests](requests) | The three customer requests |
| [runs](runs) | Full recordings: every event, build, test and cost |
| [experiments](experiments) | The wrong-rule experiment |
| [demo](demo) | The website |

It builds on earlier work of mine: [ai-workflow-playbooks](https://github.com/varunk130/ai-workflow-playbooks) for the specification, testing and review steps, [ai-pm-agents-suite](https://github.com/varunk130/ai-pm-agents-suite) for turning feedback into a request, [AI-Eval-Skills](https://github.com/varunk130/AI-Eval-Skills) for grading, and [ai-ux-skill-library](https://github.com/varunk130/ai-ux-skill-library) for the screens.

[MIT license](LICENSE)
