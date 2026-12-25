# Clientelligence (CI): design

One place for everything known about a client, with the evidence behind every conclusion, that both a person and agents can read and write.

## Goals

1. **A standard way to store and ingest client information.** Emails, web pages, documents, meeting notes: kept as raw originals, each with where it came from.
2. **Structured context on top of the raw material.** Facts, problems, ideas, demos, tasks, questions and briefs, each linked to the sources that support it.
3. **Programmatic access for agents.** A REST API, an MCP endpoint and a CLI, all with the same operations. An agent can get the structured view, and can always get back to the raw original.
4. **A workflow:** investigate → find problems → come up with ideas → sort and pick → build demos → onboard, with tasks that can be given to an agent or turned into a GitHub issue.
5. **Digestible for a person.** A client overview that leads with the most important problems and facts, and every claim is one click from its evidence.

## Rules

- **No client data in this repository.** It is public. Client data lives only in the database. The repository holds synthetic demo data (`server/seed/demo.ts`: a made-up bakery).
- **Sources are never changed after ingest.** Corrections are new items that link to the source.
- **Secrets are redacted at ingest** (passwords, card numbers, API keys, tokens): see `server/ingest/redact.ts`.
- **The app does not call a language model.** Agents (Claude Code sessions using the skill, CLI or MCP) do the reading and thinking, and write their results back. This keeps the app free of model keys and model costs.

## Data model

Three tables carry almost everything.

### `clients`
`id` (uuid), `slug` (unique), `name`, `stage` (`lead` | `investigating` | `ideating` | `building` | `onboarding` | `active` | `paused` | `closed`), `summary` (markdown), `attrs` (jsonb), `created_at`, `updated_at`.

### `sources`: raw material, with provenance
| Column | Meaning |
|---|---|
| `id` uuid, `client_id` | |
| `kind` | `email` \| `web_page` \| `document` \| `image` \| `meeting_note` \| `chat` \| `transcript` \| `repo` \| `note` \| `other` |
| `title` | |
| `uri` | Where the original lives (URL, `gmail://thread/…`, file path) |
| `origin` | How it reached us, in words ("forwarded by Joe", "linked from email X", "crawled from homepage") |
| `parent_id` | The source this one was found in (an attachment's email, a page's linking page). This is how recursion is recorded |
| `author`, `authored_at` | Who made it and when, if known |
| `captured_at`, `captured_by` | When we took it, and which person or agent |
| `content_text` | Text of the original (or notes about it when copying is not allowed) |
| `content_kind` | `verbatim` \| `notes` (our own words; the original is at `uri`) |
| `mime`, `blob` (bytea, ≤ 10 MB), `blob_name` | The original file, when there is one |
| `sha256` | Of the text or blob. `(client_id, sha256)` is unique: ingesting twice is harmless |
| `sensitivity` | `public` \| `internal` \| `confidential` |
| `attrs` jsonb | Anything else (headers, link lists) |

### `items`: structured context
`id` uuid, `client_id`, `type`, `title`, `body` (markdown), `status`, `attrs` (jsonb), `created_by`, `created_at`, `updated_at`.

| `type` | What it is | `status` values | Common `attrs` |
|---|---|---|---|
| `fact` | One thing we know | `verified` \| `inferred` \| `disputed` \| `stale` | `category`, `confidence` (0–1) |
| `problem` | A problem or gap the client has | `open` \| `validated` \| `addressed` \| `dismissed` | `severity` 1–5, `impact`, `who` |
| `idea` | A solution idea | `new` \| `shortlisted` \| `picked` \| `building` \| `demoed` \| `rejected` | `impact` 1–5, `effort` 1–5, `confidence` 1–5, `version` |
| `demo` | A built version of an idea | `planned` \| `building` \| `live` \| `shown` \| `retired` | `url`, `repo`, `version`, `feedback` |
| `task` | Work to do | `todo` \| `doing` \| `blocked` \| `done` | `assignee` (`joe` or an agent name), `kind` (`investigate` \| `ideate` \| `build` \| `onboard` \| `follow_up`), `due`, `issue_url`, `brief` |
| `question` | Something to ask the client | `open` \| `asked` \| `answered` | `answer` |
| `person` | A contact | `active` | `role`, `email`, `phone`, `org` |
| `org` | A company, brand or product of the client | `active` | `url`, `launch` |
| `brief` | A written summary or report | `draft` \| `current` \| `superseded` | `audience` |
| `decision` | Something decided, with the reason | `made` \| `reversed` | |

Idea score = `impact × confidence ÷ effort`, computed on read.

### `links`: evidence and relationships
`id`, `client_id`, `from_item` (item id), `to_item` (item id, nullable), `to_source` (source id, nullable), `rel`, `quote` (the exact supporting words, short), `locator` (page, heading, or character range), `note`, `created_by`, `created_at`. Exactly one of `to_item` / `to_source` is set.

`rel` values: `evidence` (item → source or fact), `addresses` (idea → problem), `implements` (demo → idea), `iterates` (idea → earlier idea), `about` (anything → person/org), `blocks`, `relates`, `answers` (fact → question), `for` (task → any item).

### Also
- `events`: append-only log of every write (`at`, `actor`, `action`, `entity`, `entity_id`, `client_id`, `summary`). Shown as the activity feed.
- `api_tokens`: `id`, `name`, `token_hash` (sha256), `scopes` (`read` | `write`), `created_at`, `last_used_at`, `revoked_at`.

## Access

- **Person:** one admin login (username and password; scrypt hash in the `ADMIN_PASSWORD_HASH` setting), cookie session.
- **Agents:** `Authorization: Bearer <token>`. Tokens are made with `npm run token -- <name>`, shown once, stored hashed.
- Everything under `/api` except `/api/health` and `/api/auth/*` needs one of the two. So does `/mcp`.

## API (`/api/v1`)

All JSON. Lists accept `?q=` (text search), `?limit=`, `?offset=`.

| Method and path | Does |
|---|---|
| `GET /clients`, `POST /clients`, `GET /clients/:slug`, `PATCH /clients/:slug` | Clients |
| `GET /clients/:slug/overview` | Counts, top problems (by severity), top ideas (by score), key facts, open questions, open tasks, recent activity: the digest |
| `GET /clients/:slug/sources?kind=&parent=`, `POST /clients/:slug/sources` | List (no text or blob), ingest (JSON; `blob_base64` optional) |
| `GET /sources/:id`, `GET /sources/:id/raw` | Full source with text, children and the items citing it; the original file or text |
| `GET /clients/:slug/items?type=&status=&assignee=`, `POST /clients/:slug/items` | List, create. Create accepts `links: [{rel, to_item?, to_source?, quote?, locator?}]` in the same call |
| `GET /items/:id`, `PATCH /items/:id`, `DELETE /items/:id` | An item with its links in both directions, resolved to titles; `PATCH` merges `attrs` |
| `POST /items/:id/links`, `DELETE /links/:id` | Add or remove a link |
| `GET /clients/:slug/search?q=` | Full-text search over sources and items |
| `GET /clients/:slug/export` | Everything about the client as one JSON document, minus blobs |
| `POST /clients/:slug/import` | Bulk ingest: `{sources: [...], items: [...], links: [...]}` using caller-chosen `ref` strings in place of ids, so a whole investigation can be loaded in one call |
| `GET /tasks?assignee=&status=` | Tasks across clients: an agent's work queue |
| `GET /events?client=` | Activity |

## MCP (`POST /mcp`, streamable HTTP, stateless)

Tools mirror the API: `list_clients`, `get_overview`, `search`, `list_sources`, `get_source`, `add_source`, `list_items`, `get_item`, `add_item`, `update_item`, `add_link`, `my_tasks`, `bulk_import`.

## CLI (`bin/ci.mjs`, no dependencies)

Reads `CI_URL` and `CI_TOKEN` (or `~/.config/clientelligence/config.json`). `ci clients`, `ci overview <client>`, `ci search <client> <q>`, `ci sources <client>`, `ci source <id> [--raw]`, `ci add-source <client> --kind … --title … --uri … (--file path | --text …)`, `ci items <client> --type …`, `ci item <id>`, `ci add-item <client> --type … --title … [--body …] [--status …] [--attrs json] [--evidence sourceId:"quote"]`, `ci update-item <id> …`, `ci link <from> --rel … (--to-item | --to-source) …`, `ci tasks [--assignee …]`, `ci import <client> file.json`, `ci export <client>`, `ci issue <itemId> --repo owner/name` (creates a GitHub issue with `gh` from a problem, idea or task, and writes the link back).

## Web app

- **Clients:** cards with stage and counts.
- **Client overview:** the summary, then "What matters most": top problems, key facts, top ideas, open questions, tasks, activity. Every row shows how many pieces of evidence it has.
- **Sources:** a tree (parent → children) with kind, origin and date. A source page shows the provenance, the raw text, the original file, and everything that cites it, with the quotes highlighted.
- **Facts, Problems, Ideas, Demos, Tasks, Questions, People and brands, Briefs:** a list per type with filters and inline status change. Ideas has a board by status and a sort by score.
- **Item page:** body, fields, evidence (quote → source link), related items in both directions, and actions: edit, change status, **assign** (to Joe or an agent name), **copy agent brief** (a ready prompt with the item, its evidence and the CLI commands to report back), **create GitHub issue** (opens GitHub's new-issue page filled in, for a repository named in the client's settings).
- **Search** across everything for a client.
- Works on a phone at 390 px.

## Agents and Joe's systems

- A skill, `clientelligence`, tells any Claude Code session how to read and write CI with the CLI. `clientelligence-ingest` covers taking in an email, its attachments and its links, recursively. `clientelligence-investigate` covers going from sources to facts, problems, ideas and a brief.
- Tasks assigned to an agent name are that agent's queue (`ci tasks --assignee <name>`).
- GitHub issues are created from items, and the item keeps the issue's link.

## Later

Object storage for large files; several users and per-client access; a client-facing portal; drafting by a model inside the app; Gmail and Drive ingest on a schedule; embedding search; two-way sync with GitHub issues and Mission Control.

## Response shapes

Exact field names are in [`shared/types.ts`](../shared/types.ts). Lists answer `{ items: [...], total }` (sources: `{ sources: [...], total }`; clients: `{ clients: [...] }`; search: `{ hits: [...] }`; events: `{ events: [...] }`). Errors answer `{ error }` with a 4xx or 5xx status. Auth: `POST /api/auth/login {username, password}`, `POST /api/auth/logout`, `GET /api/auth/me` → `Me` or 401.
