# Clientelligence

**Live:** https://jf4.dev/clientelligence (sign-in needed; the first visit after a quiet spell takes a few seconds). Board: https://jf4.dev/clientelligence-board

![Client overview](docs/screenshots/overview.png)

| A source, with the quotes that cite it | Ideas, scored |
|---|---|
| ![Source page](docs/screenshots/source.png) | ![Ideas](docs/screenshots/ideas.png) |

Screenshots show the made-up demo client. More in [docs/screenshots](docs/screenshots).

One place for everything known about a client, with the evidence behind every conclusion, that a person and agents can both read and write.

Raw material (emails, web pages, documents, meeting notes) is stored with where it came from. On top of it sit facts, problems, ideas, demos, tasks, questions and briefs, each linked to the sources that support it. See [docs/design.md](docs/design.md).

The app calls no language model. Agents read and think, and write their results back through the REST API, the MCP endpoint or the `ci` command.

## The no-client-data rule

**This repository is public and holds no client data.** Client data lives only in the database. The only data here is [a made-up bakery](server/seed/demo.ts). Never commit real names, messages, documents, exports, import bundles, screenshots of real records or tokens, including in tests, issues and pull requests.

Secrets are masked at ingest (passwords after a label, card numbers, API keys, tokens). This is a safety net, not a guarantee: it reads text and text files, not PDFs, images or office documents. Do not ingest a file that contains secrets.

## Run it

Needs Node 22 or later.

```sh
npm install
npm run setup:dev   # writes .env with a random admin password (DEV_ADMIN_PASSWORD)
npm run dev         # web on http://localhost:5173, API on :8080
```

With no `DATABASE_URL` the data is in memory, holds the demo client, and resets at each start. Sign in as `joe` (or `ADMIN_USERNAME`).

```sh
npm run typecheck
npm test
npm run build && npm start   # serves the built app on :8080
```

## Tokens

```sh
npm run token -- my-agent          # read and write
npm run token -- viewer --read     # read only (needs DATABASE_URL)
```

The token is shown once. With `DATABASE_URL` it is saved (hashed). Without, it prints a line for `BOOTSTRAP_TOKEN_HASHES`; put it in `.env` and restart. To revoke: `UPDATE api_tokens SET revoked_at = now() WHERE name = '...'`, or remove it from `BOOTSTRAP_TOKEN_HASHES`.

## API

Everything is under `/api/v1` and takes `Authorization: Bearer <token>` (the web app uses a cookie). The routes are listed in [the design](docs/design.md#api-apiv1); the shapes are in [shared/types.ts](shared/types.ts). Errors answer `{ "error": "..." }`.

```sh
curl -s -H "Authorization: Bearer $CI_TOKEN" $CI_URL/api/v1/clients/demo-bakery/overview
curl -s -H "Authorization: Bearer $CI_TOKEN" -H 'Content-Type: application/json' \
  -d '{"kind":"note","title":"Call","content_text":"Orders are retyped nightly."}' \
  $CI_URL/api/v1/clients/demo-bakery/sources
```

## CLI

```sh
npm link            # or run node bin/ci.mjs
export CI_URL=http://localhost:8080 CI_TOKEN=...
ci help
ci overview demo-bakery
ci add-source demo-bakery --kind document --title "Order sheet" --file ./sheet.csv
ci add-item demo-bakery --type fact --title "Orders are retyped" --evidence SOURCE_ID:"retyped nightly"
ci tasks --assignee my-agent
```

Settings can also go in `~/.config/clientelligence/config.json` as `{"url": "...", "token": "..."}` (make it readable only by you). `ci issue <itemId>` needs the [GitHub CLI](https://cli.github.com) and refuses a public repository unless given `--allow-public`.

## MCP

```sh
claude mcp add --transport http clientelligence $CI_URL/mcp --header "Authorization: Bearer $CI_TOKEN"
```

Tools: `list_clients`, `add_client`, `get_overview`, `search`, `list_sources`, `get_source`, `add_source`, `list_items`, `get_item`, `add_item`, `update_item`, `add_link`, `my_tasks`, `bulk_import`.

## Deploy

`gh workflow run deploy.yml`, run by hand, tests `main` and deploys it to Google Cloud Run (service `clientelligence`, 0 to 1 instances, 512 MiB) with keyless GitHub Actions. The deploy is skipped until `GCP_PROJECT_ID` is set.

| Kind | Name | Value |
|---|---|---|
| Variable | `GCP_PROJECT_ID`, `GCP_PROJECT_NUMBER`, `GCP_REGION` | The project |
| Variable | `GCP_WIF_PROVIDER`, `GCP_DEPLOYER_SA`, `GCP_RUNTIME_SA`, `GCP_BUILDER_SA` | Workload identity and service accounts (the last two as the workflow expects: runtime is an email, builder is used as `projects/…/serviceAccounts/…`) |
| Variable | `DATABASE_URL_SECRET` | Name of the Google Secret Manager secret holding the Postgres address. Empty means demo data in memory |
| Secret | `ADMIN_PASSWORD_HASH` | `printf %s "$PASSWORD" \| npm run hash-password` |
| Secret | `BOOTSTRAP_TOKEN_HASHES` | `{"name":"sha256"}`, from `npm run token` |

The runtime service account needs access to the database secret. `APP_URL` is set to the service's `run.app` address; a custom domain needs that line in the workflow changed.

## Licence

[MIT](LICENSE)

## Agent skills

[`skills/`](skills) holds three Claude Code skills: `clientelligence` (read and write), `clientelligence-ingest` (take in an email, its attachments and its links, with provenance) and `clientelligence-investigate` (from sources to facts, problems, ideas and a brief). Copy them into `~/.claude/skills/` to use them.

## Issues

[Issues](https://github.com/joeflack4/clientelligence/issues). For Joe: the [board](https://jf4.dev/clientelligence-board), and the [private board](https://jf4.dev/clientelligence-private-board) with its [private repo](https://github.com/joeflack4/clientelligence-private) for security, accounts and hosting.
