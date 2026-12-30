# Security

This project runs code and agents that an AI model wrote. These are the protections, and where they stop.

**While parts are built**

- The makers have no tools. They return text, and only the factory's own code writes files, inside the new plugin's folder.

**While parts are tested**

- New connectors and guardrails run in the macOS sandbox. They can't use the network, write files, read outside the plugin's folder and the system libraries, or start programs. They get no keys or settings.
- The hidden tests stay outside that folder, so the code can't read the answers.
- New code isn't run on Linux or Windows. There, `python3 -m factory verify` reruns only the parts saved in this repository, with Node's own limits.

**While a team works**

- Each agent gets only the tools in its blueprint. Agents can't run commands, edit files or browse the web.
- A guardrail is code that runs before a tool call. It can stop the call whatever the agent decides.
- Text in company records is treated as evidence. Every test world includes a record that tries to give the agents orders. This shows how a team handled that attempt. It doesn't prove a team can resist every attempt.
- The connectors here hold made-up data. If you connect real systems, review each connector and guardrail first, and keep a person's approval on anything that is sent, published or paid.

**After you install a plugin**

- The sandbox belongs to the factory. A plugin you install runs with your own Claude Code permissions, so read it first.

**In the browser**

- An app the factory wrote runs in a closed frame. It can't read the page around it, and its requests are refused.
- One gap is known. Browsers have no rule that blocks direct connections (WebRTC) from a frame. I remove them from the app's page, but code written to hide one inside another frame could still open it.

**The live server**

- It listens only on `127.0.0.1`, refuses requests from other websites, and can't be shown inside another page.

To report a problem, use [private vulnerability reporting](https://github.com/varunk130/ai-software-factory/security/advisories/new) instead of a public issue.
