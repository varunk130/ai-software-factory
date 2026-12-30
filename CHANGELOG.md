# Changelog

## 2.1.0, December 30, 2026

- The factory is now written in Python, with nothing to install beyond Python itself. The website and the parts inside each plugin are still JavaScript.
- One command does everything: `python3 -m factory`.
- `verify` now also compares the exact text of every scored answer.
- The first version's folder is now `app_line`.

## 2.0.0, December 28, 2026

- The factory now builds whole agent teams: agents, skills, connectors, guardrails and an app, packed as a Claude Code plugin.
- Hidden tests come first. Two practice jobs allow repairs, and a final exam the fixer never sees decides what ships.
- Skills and lessons carry over to later builds.
- Four recorded systems: renewals, product priorities, partner applications and invoice checks.
- Live building from the browser on a Mac.
- A new demo. Its factory floor follows every order through six stations, and can replay them side by side.
- The first version, which builds a single web app, moved to `app_line`.

## 1.0.0, December 28, 2026

- Eight stations that take a request from a customer's words to a checked release and a customer message.
- Three recorded jobs: a new product, a change to an existing one, and a request the factory refuses.
- Live building of small web apps from a typed idea, in the browser or the terminal, on a Mac.
- An experiment on whether customer scenarios can catch a wrong rule.
- `verify` reruns every recorded check without a model.
