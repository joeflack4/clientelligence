---
name: clientelligence
description: Read and write Clientelligence (CI), the store of everything known about each client, with evidence. Use to look up a client's context, facts, problems, ideas, demos, tasks or raw sources, to record something learned about a client, to work a task assigned to you there, or to turn an item into a GitHub issue. Use for 'check CI', 'what do we know about <client>', 'add this to CI', 'my CI tasks'.
---

# Clientelligence (CI)

CI holds, for each client: **sources** (raw originals: emails, pages, documents, notes, each with where it came from) and **items** built on them (fact, problem, idea, demo, task, question, person, org, brief, decision), joined by **links** that carry the supporting quote.

## Set up

The CLI is `ci` (`bin/ci.mjs` in the clientelligence repo; `node ~/projects/clientelligence/bin/ci.mjs` if it is not on the PATH). It reads `CI_URL` and `CI_TOKEN`, or `~/.config/clientelligence/config.json`. Never print the token. If neither exists, tell the person; don't make a token yourself. Add `--json` to any command for machine output.

## Rules

1. **Client information goes only into CI.** Never into a git repository, an issue on a public repository, a web search, a post or a video. Don't name a client outside CI unless the person does.
2. **Every fact, problem and brief needs evidence:** a link to a source with the exact words that support it. If it is your reasoning and not something a source says, give it status `inferred` and link the facts it rests on.
3. **Never change a source.** Add a new one, or add an item that corrects it.
4. **Look before you add.** Search first, and update the existing item when there is one.
5. **Say who you are:** pass `--by <your session or agent name>` when the command has it.

## Read

```bash
ci clients
ci overview <client>                 # the digest: top problems, key facts, top ideas, questions, tasks
ci search <client> "<words>"
ci items <client> --type problem     # fact | problem | idea | demo | task | question | person | org | brief | decision
ci item <id>                         # with its evidence and related items
ci sources <client>
ci source <id>                       # provenance and full text
ci source <id> --raw > file          # the original file
ci export <client> > client.json     # everything, minus files
```

Start with `overview`. Follow an item's evidence to its source when the wording matters.

## Write

```bash
ci add-source <client> --kind note --title "…" --origin "how it reached us" --text "…"
ci add-item <client> --type fact --title "…" --status verified --attrs '{"category":"pricing","confidence":0.9}' --evidence <sourceId>:"exact quote"
ci update-item <id> --status validated --attrs '{"severity":4}'
ci link <fromItemId> --rel addresses --to-item <problemId>
ci import <client> bundle.json       # many sources, items and links in one call
```

Links: `evidence` (item → source or fact), `addresses` (idea → problem), `implements` (demo → idea), `iterates` (idea → earlier idea), `about`, `blocks`, `relates`, `answers` (fact → question), `for` (task → item).

Idea attributes `impact`, `effort`, `confidence` are 1 to 5; the score is impact × confidence ÷ effort.

## Tasks assigned to you

```bash
ci tasks --assignee <your name> --status todo
ci update-item <taskId> --status doing
```

Do the task, record what you learned or built as items with evidence, then set it `done` (or `blocked`, with the reason in the body). A demo you build becomes a `demo` item linked `implements` to its idea, with `url` and `repo`.

## GitHub issues

```bash
ci issue <itemId> --repo owner/name
```

Creates the issue with `gh` and stores its link on the item. Use a **private** repository for anything that names or describes a client. For the public clientelligence repository, write the issue by hand in generic words.

## Related skills

`clientelligence-ingest` (take in an email, its attachments and links) and `clientelligence-investigate` (from sources to facts, problems, ideas and a brief).
