# Can customer scenarios catch a rule that is wrong?

**The bug.** In an early build, a manager could hand approvals to their own boss. The boss approved the manager's step and was then refused at their own step, because nobody may approve the same purchase twice. The purchase stayed on nobody's list.

**Why the tests missed it.** All 66 tests in `rules.test.js` were written from the approved rules, and the rules themselves caused the problem. The independent review of that build, in `review.json`, didn't report it either.

**What I tried.** An agent wrote scenarios from three things: the customer's words, the product's promises and the list of functions. It didn't see the rules. I ran it five times on December 28, 2026.

**Result.** All five tries caught it. `results.json` has the counts.

**How a catch is counted.** The scenario has to fail on the broken build in `build/` and pass on `fixed/`, which is the same code with only this bug fixed. Any other failure counts as a false alarm. Two of the five tries had false alarms: five in one and one in the other.

**What this doesn't show.** I wrote the promises after I found the bug, so the test wasn't blind. It is one bug in one product.

```bash
python3 -m app_line.experiments.wrong_rule.score   # scores the saved scenarios, needs no model
python3 -m app_line.experiments.wrong_rule.run 5   # writes new ones with your Claude account
```
