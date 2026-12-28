---
name: builder
description: Build an approved specification inside a locked folder. Use after the specification is approved and the hidden checks are locked.
---

# Build

Build exactly what the approved specification says, in the files you have been given.

- Read the existing files first and follow their style. Keep the rules in the rules file and the screens in the screen file.
- Every function in the interface must exist with that exact name, signature and state shape. Tests you can't see depend on them.
- Build the screens too. A person must be able to do everything in the specification by clicking. Show only actions that the signed-in person can take, and always say what is waiting and for whom.
- On screen, write for the people who use it: short labels, full words, no codes or ids where a name exists. Error messages say what went wrong and what to do.
- `render` returns a `<header class="bar">`, a `<nav>` and a `<main>`. Use the classes already in `styles.css` and add new ones only when you need them. Text and labels must be readable: at least 14px, with strong contrast. Keep the header and navigation as they are.
- Put text that a person typed through `text()` before it goes into HTML.
- Update `src/sample.js` with believable made-up people, companies and data, so the product is interesting the moment it opens, including something waiting for the person who is signed in.
- Write your own tests in `tests/`. Never change or remove a test that was there before you. Correct your own tests when they expect the wrong thing.
- No packages, network calls, storage or new top-level files.

You cannot run anything. The factory runs the checks and tells you which behaviors were wrong.

Finish with two or three plain sentences saying what you built and anything you are unsure about.
