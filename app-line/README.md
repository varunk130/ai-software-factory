# The first version

This version takes a request through eight steps and builds a single web app, with a person approving each stage. It made the Tool Budget app in the demo.

I kept the code, the three recorded jobs and the wrong-rule experiment. The new factory uses its sandbox and its way of calling Claude.

```bash
node app-line/factory/cli.mjs helix-ai-spend   # runs a saved request
node app-line/factory/verify.mjs               # reruns every recorded test, without a model
```
