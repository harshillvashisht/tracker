---
name: verify
description: Check the tracker after any code change, before saying the work is done.
---
1. Run `npx tsc -b`, `npx vitest run` and `npm run build`. Paste any failure.
2. If src/score.ts changed, confirm tests cover: empty week, all targets met, over target (capped at 100), exam week, week spanning two months.
3. Search the diff for service_role and toISOString. Either one is a failure.
4. List what you could not check.
