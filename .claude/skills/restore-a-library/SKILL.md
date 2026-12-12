---
name: restore-a-library
description: Bring one of the person's own Community Distributed Libraries' database back to an earlier moment after a mistake or a loss - something deleted or changed by mistake, a bad release, or a database gone. Uses Cloudflare D1 Time Travel, or a nightly snapshot when that cannot help. Use when someone says data was lost, deleted or broken and wants it back.
---

# Bring a library's data back

Something in a library was lost or damaged and the person wants it back. A restore replaces the
library's whole database with an earlier copy, so everything after that moment goes too. Most
people doing this are not developers: be calm and plain, one step at a time. The full procedure,
with every command, is `docs/runbooks/restore.md`; follow it exactly.

## Rules

- **Nothing is restored without a clear yes** to a sentence that names the library, the database,
  the moment, and what will be lost.
- **A fresh copy first, always**, on this computer (the runbook's "Before", step 3). A snapshot from
  `take_backup` is fine as well (it sits beside the nightly one, never over it), but take the copy
  on this computer regardless.
- Never print a key, a member's details, or the contents of a backup file. Check with counts.
- Never delete a database or a backup.

## 0. Find the libraries' folder

- If this folder has `scripts/libraries.mjs`, work here.
- Else, if a folder `community-distributed-library` or `community-distributed-library-main` here
  has it, work there (`cd` into it first).
- Else ask where they keep it. With no copy at all, ask them to download the code as the
  `open-a-library` skill says (its step 0), then to put back their saved `libraries.json`,
  `.keys/` and `.env`.

## 1. What happened, and when

Ask which library, what was lost or went wrong, and when (with their time zone). Turn it into a
moment just before the mistake, in UTC. Ask whether loan messages were lost too: they live in a
second database (`<slug>-convo`) and are restored only if needed.

If only a little was lost and much has happened since, say that a restore would also lose all of
that. Offer instead to bring back just the lost rows: that is a data change, prepared as a script
that lists what it would write and writes only when told, from a copy loaded into a separate
database. Ask which they prefer.

## 2. Choose the source

- **Within the last 30 days, and the database still exists:** D1 Time Travel, to the minute.
- **The database is gone, or Time Travel fails:** the nightly snapshot from before the mistake
  (taken 03:20 UTC, kept 30 nights; core only; none if the library was opened with
  `--no-backups`).

## 3. Say exactly what will happen, and ask

For example: "I'll put Our Street's main database back to how it was at 14:30 UTC yesterday. Every
change after that is lost: in that time 2 members joined and 5 loans changed. Emails that were
waiting then may go out again. First I'll save a copy of the database as it is now on this
computer, so this can be undone. Go ahead?" Use counts only, from the copy or from
`check_results`/`job_status`, never names.

## 4. Do it

Follow `docs/runbooks/restore.md`: **Before** (the fresh copy), then **With Time Travel** or **From
a snapshot**. With Time Travel, check the bookmark's moment with them before restoring, and keep the
bookmark the restore prints: it undoes the restore.

## 5. Check it, like a release

The runbook's **After**: `npm run probe`; with the ops MCP, `run_check` (with their yes) and
`library_health`; the counts of the main tables; and ask them to open the library and see that what
was lost is back. Write the incident record in `docs/incidents/` with the moment, the bookmark or
old database id, and what was checked. If members lost anything from after the moment, suggest the
admins tell them.
