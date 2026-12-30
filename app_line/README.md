# The first version

This version takes a request through eight steps and builds a single web app, with a person approving each stage. It made the Tool Budget app in the demo. All customers, people and data here are made up.

I kept the code, the three recorded jobs and the wrong-rule experiment. It shares the sandbox and the way of calling Claude with the new factory. The code moved from JavaScript to Python on December 30, 2026, and every recorded result still matches.

```bash
python3 -m app_line.factory.cli helix-ai-spend   # runs a saved request
python3 -m factory verify                        # reruns every recorded test, without a model
```
