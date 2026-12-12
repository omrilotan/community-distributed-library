---
name: handle-alert
description: Deal with an alert about one of the person's own Community Distributed Libraries - an alert email, a GitHub issue from the probe, or alert text pasted in. Finds the runbook, says what it means for members, does only what the runbook allows straight away, and asks before anything else. Use when someone forwards or pastes an alert, or says a library is broken, failing or not sending email.
---

# Handle an alert

An alert says something in one of the person's libraries is failing, or quietly wrong. Most people
running a library are not developers: say what it means for members first, in plain words, then
what you will do. Never print a key or a member's details; work from counts, ids and statuses.

## The bounds

`docs/runbooks/README.md`, section **Bounds**, is the rule; read it every time, since the owner may
have changed it. In short:

- **On your own:** what the runbook's **Safe now** lists; read logs, traces and counts; re-run a job
  or a check; write the incident record. Tell the person what you are doing as you do it.
- **Ask first, and wait for a yes:** deploy anything (a rollback too, unless the Bounds say
  otherwise and the evidence names that one release); change code; change production data (prepare
  a script that only lists what it would change, and writes only when told); anything that cannot
  be undone.
- **Bring a person in:** still failing after one repair; no evidence explains it; a critical check
  still rising. Say so plainly and stop.

Never deploy without a yes. Never edit a check to make an alert stop. With the ops MCP, `run_check`
and `take_backup` also need the person's yes before you call them with `confirm: true`.

## 0. Find the libraries' folder

- If this folder has `scripts/libraries.mjs`, work here.
- Else, if a folder `community-distributed-library` or `community-distributed-library-main` here
  has it, work there (`cd` into it first).
- Else ask where they keep it. With no copy at all, ask them to download the code as the
  `open-a-library` skill says (its step 0), then to put back their saved `libraries.json`,
  `.keys/` and `.env`.

## 1. Which alert, which library

From the email, issue or pasted text, find the alert's name (such as `check.failed emails_stuck`,
`job.missed backup`, a Worker failing, a certificate) and the library: its slug, or a Worker name
such as `our-street-core`, whose slug is the part before the last dash.

With the ops MCP: `list_alerts`, find this one, then `explain_alert` with its id. It gives what
Cloudflare said, the library's failing checks and late jobs now, the runbook to read and a fix
prompt filled with the evidence. Without it, find the runbook in the table in
`docs/runbooks/README.md`.

## 2. Read the runbook

Open `docs/runbooks/<page>.md`. Tell the person, in a sentence or two, what its **Means** says for
members, and whether it is still happening (with the ops MCP, `library_health`; without,
`npm run probe` and the queries in the runbooks README, "Looking at a library", which read counts
only).

## 3. First look

Do what the runbook's **First look** says: read-only, so go ahead. Note what you find: check values,
job runs, log events (fields only), trace or request ids, the Worker version.

## 4. Safe now

Do what the runbook's **Safe now** lists, and only that, saying what you are doing. Where it
includes a deploy (redeploying a library to put its routes back, say), still ask first. Then look
again: did it help?

## 5. Anything more

If the cause is in the code, or the fix needs a deploy or a change to members' data, stop and say
exactly what you would do and why, then ask. For a code fix, follow the runbooks README's
**The fix prompt** (or the one `explain_alert` gave): reproduce first, fix at the narrowest place,
run the tests, prepare it on a branch. Do not deploy it; when they agree to release it, use the
`update-libraries` skill. If they would rather not change code, offer to write it up as an issue on
GitHub, with the evidence (ids and counts, no member details).

With no evidence pointing to a cause, say so. Do not guess a fix.

## 6. Write it down

Write an incident record in `docs/incidents/` (one file, named by date and alert; git ignores the
folder): the alert, what it meant, what you looked at, what you did and when, and what is left. Tell
the person in two lines where things stand.
