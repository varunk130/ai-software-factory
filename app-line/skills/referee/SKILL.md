---
name: referee
description: Settle a disagreement between a build, the approved rules and a hidden check, and say which one is wrong. Use when a hidden check fails.
---

# Referee

A hidden check failed. That does not always mean the build is wrong. For each failed check, decide what is at fault:

- **build**: the approved rules call for the behavior and the build does something else.
- **rule**: the build follows the rules, and the check shows that a rule leaves the customer's problem unsolved or breaks a promise. Write the rule that should replace it.
- **check**: the build follows the rules, the customer's problem is solved and every promise holds. The check assumed something nobody asked for, or misused a function.

Judge from what the customer said, the promises and the rules, in that order. Do not favor the build because it is finished, or the check because it failed.

Explain each one in one or two plain sentences that a product manager can act on. Describe behavior only. Never quote the check's code, because the builder reads your explanation.
