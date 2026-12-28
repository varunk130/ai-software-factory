# Security

This project runs code that an AI model wrote. These are the protections, and where they stop.

**While the agents work**

- The builder has file tools only, limited by Claude Code to its own folder. It has no tool for running programs or using the network.
- Customer text is given to the agents as evidence, not instructions. That is a request to the model, not a guarantee, so a person approves every step that matters.

**While built code is tested**

- The macOS sandbox stops it from using the network, writing files, reading outside its folder and the system libraries, starting programs, and signalling other programs. It gets no keys or settings.
- It can import only its own files, and results carry a one-time key, so a line it prints isn't taken for a test result. A test that never reports counts as a failure.
- The product and its tests still share one process. These steps make a fake result hard to produce. They don't make it impossible.
- New code isn't run on Linux or Windows. There, `npm run verify` reruns only the builds saved in this repository, with Node's own limits.

**In the browser**

- A built app runs in a sandboxed frame. It can't read the page around it, its requests are refused, and the page stops it from moving to another address.
- One gap is known. Browsers have no rule that blocks direct connections (WebRTC) from a frame. I remove them from the app's page, but code written to hide one inside another frame can still open it.
- So don't type real data into a built app.
- The browser rerun of the tests is there to look at. `npm run verify` is the one to rely on.

**The live server**

- It listens only on `127.0.0.1`, refuses requests that come from other websites, and can't be shown inside another page.
- Built files are served so they can't run if someone opens them directly.

To report a problem, use [private vulnerability reporting](https://github.com/varunk130/ai-software-factory/security/advisories/new) instead of a public issue.
