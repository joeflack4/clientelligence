---
name: clientelligence-investigate
description: Turn a client's sources in Clientelligence (CI) into understanding and options: facts with evidence, the client's problems ranked, solution ideas scored and linked to problems, open questions, next tasks, and a short brief. Also re-runs after new sources arrive, and iterates ideas after feedback. Use for 'investigate <client>', 'what are their problems', 'come up with ideas for <client>', 'update the brief'.
---

# Investigate a client

Read the `clientelligence` skill first for set-up and rules.

## Steps

1. **Read everything:** `ci overview <client>`, then `ci export <client>` and each source's text. Note what is new since the current brief.
2. **Facts.** One statement each, with the exact supporting quote and its source. Give a `category` (identity, product, pricing, timeline, audience, process, technology, numbers, people, stated wish) and a `confidence`. When two sources disagree, record both facts and mark them `disputed`, linked `relates`.
3. **People and brands:** a `person` or `org` item for each, linked `about` from the facts that describe them.
4. **Problems.** What is broken, missing, slow, risky or inconsistent for the client, or stands between them and what they say they want. Each needs: who it hurts, `severity` 1 to 5, and evidence (facts or sources). Prefer a few well-supported problems to a long list.
5. **Ideas.** For each important problem, several different ways to help, sized to what can be built and shown in hours or days. Each idea: a one-line pitch as the title, what the client would see in the body, `impact`, `effort`, `confidence`, and an `addresses` link to its problem. Include at least one idea that joins several problems, and one that is cheap enough to demo tomorrow.
6. **Questions** the client could answer that would most change the ranking. Mark what each would decide.
7. **Tasks:** the next steps, each with an `assignee` (the person, or an agent name) and a `kind`.
8. **Brief.** One `brief` item, status `current` (set the previous one to `superseded`): who they are, what they want in their words, the three to five problems that matter most, the recommended ideas and why, what to ask next. Every claim cites an item or source by id. Under 600 words.
9. **Update the client's summary** (five lines at most) and stage.

## After feedback

Record the feedback as a source. For each idea it touches: reject it, or make a new idea linked `iterates` to the old one with `version` raised by one, and adjust the scores. Then refresh the brief.

## When picked

For an idea with status `picked`: make `build` tasks, and when a demo exists add a `demo` item linked `implements`, with its address and repository. Several demos of one idea are fine: they are versions to compare.
