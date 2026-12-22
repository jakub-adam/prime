# Prime: rules for Claude

Prime is a personal health app (Vite, React, TypeScript, Tailwind, Recharts, PWA). Read `README.md` and `docs/HANDOFF.md` first. The data lives in the private repo `jakub-adam/health-data`.

Claude writes most of the data straight into the JSON files, and the app is where progress is read. Reading comes first: every screen should answer "how am I doing?" in about 3 seconds.

## Privacy and data

- This repo is public. Never put real data, a token, real GPS or real screenshots in the repo, a build, a release, an Actions log or an artifact. Use the demo data.
- Never lose or overwrite data in `health-data`. Other Claude chats write to it at the same time, so pull before you push. If a push is rejected, reapply the change on the new version. Never force-push.
- Existing JSON shapes keep working. New fields are optional and documented in the `health-data` README, because other chats write those files.

## Working

- Finish a stage completely, push it, then go on. Stop only where the plan says STOP.
- Before a stage, give the plan in two sentences. Then message only when something changes or a stage is done.
- Make normal decisions yourself and list them at the end of the stage. Ask only if a wrong guess would lose data, cost money or expose something private.
- Make the smallest change that fully does the job. Reuse what exists before writing something new. Add no options, abstractions or dependencies that weren't asked for. This is about code: the screens should still look polished.
- Use Context7 for the current docs of Tauri 2, Capacitor and their plugins before writing that code.
- Skills: `ios-screens` and `ios-review` for phone layouts, `frontend-design` for the look, `mobile-native` for how the app feels on a phone, `diagnosing-bugs` only when a bug survives the first fix. Don't use the full `feature-dev` workflow, `tdd`, `to-spec`, `to-tickets`, `setup-matt-pocock-skills` or Superdesign.
- At the end of each stage, one `feature-dev` code-reviewer agent checks that stage's changes. Fix real bugs and list the rest.

## Commits

- Author and committer are the owner's identity from the existing history of the repo you commit to. The two repos differ, so check `git log` before the first commit.
- No Claude credit, no Co-Authored-By, no session trailer.

## Checks

- While editing, run only the tests for the file you changed (`npx vitest run src/core/live.test.ts`).
- Run the full unit suite, the build and the e2e suite once per stage, at the end, in parallel where possible.
- Don't re-run a check that passed unless the code it covers changed.
- One screenshot pass per UI change: 390 px and 1440 px, light and dark.
