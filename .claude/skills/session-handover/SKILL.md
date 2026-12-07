---
name: session-handover
description: Use at the start of work on Deadwater, before overwriting or regenerating hand-tuned data, maps or art, and at the end of a session to record decisions, conventions and open bugs in HANDOVER.md.
---

# Deadwater session handover

`HANDOVER.md` (repo root) is the memory between sessions. Keep it short; git history already records what changed.

- **Start:** read `HANDOVER.md`. Check an open bug still exists before acting on it.
- **Before overwriting or regenerating** anything under "Hand-tuned and generated": run `git status` and `git diff` on it, keep edits that are not yours, and ask the user if a generator would drop hand edits.
- **End:** add decisions (with date and why) and conventions, add bugs you found, delete bugs you fixed. Do not log routine changes.
