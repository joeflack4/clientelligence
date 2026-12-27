# Clientelligence: notes for agents

- **This repository is public. It holds no client data, and neither do its issues, pull requests or board.** Never name or describe a client here. Use the made-up bakery (`server/seed/demo.ts`) for examples, tests, screenshots and videos. Client data lives only in the database.
- Contract first: `shared/types.ts` and `docs/design.md`. Change them in the same pull request as the code.
- Check before a pull request: `npm run typecheck && npm test && npm run build`. `tests/access.test.ts` fails if a route is reachable without signing in.
- **Ask Joe before every deploy, and wait for his yes** (Joe, 2026-12-26: "ask me to deploy now instead of autodeploy"). Merging to `main` doesn't deploy. Say what has changed since the last deploy, then on his yes run `gh workflow run deploy.yml`, watch it, then check `/api/health` on the live address.
- Secrets live in Google Secret Manager, GitHub secrets and the Mac Keychain. Never in files, logs, commits or chat.
- The app calls no language model. Keep it that way unless an issue says otherwise and sets a daily cost limit.

## Tickets

Board: https://jf4.dev/clientelligence-board. Each issue has one `priority:*` and one `effort:*` label. Set Status to In Progress when you start and Done when merged. Merge your own pull requests once checks pass. Changes to sign-in, tokens, deletion, redaction or secrets get a second agent's review first. Issues that need Joe carry `needs-joe`.
