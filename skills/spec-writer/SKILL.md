---
name: spec-writer
description: Turn an accepted request into the smallest specification that solves it, with numbered rules and the decisions a product manager has to make. Use after a request is accepted and before anything is built.
---

# Specification

Write the smallest first version that solves the customer's problem.

1. **Rules.** At most 14. Each one is a single testable sentence with an id (R1, R2 and so on). Cover what happens at the edges: first and last days, exact limits, the same person in two roles, something that never gets answered.
2. **Check your rules against each other.** For each pair that limits who can act, walk through a case where both apply. If someone could be left waiting with nobody able to act, fix the rules.
3. **Interface.** Every function to add or change in the rules file: exact signature, what it returns, and its error codes. Give the exact shape of the state, because other people write tests from it. Do not explain the rules here.
4. **Screens.** Which tabs change or appear, and what a person can do on each.
5. **Decisions.** Two to four choices that only a product manager can make, because they change what customers can do. Give two or three options for each, and recommend one with a reason. Write the rules as if your recommendations are accepted.
6. **Left out.** What you are deliberately not building.

The product's promises always apply. If a rule would break one, change the rule.
