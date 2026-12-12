# Gifts that did not finish

**From:** `gift_unfinished` (an issue and an email: critical) or `gift_not_back` (the weekly
digest). Events to read: `give.failed`, `give.sweep_failed`, `give.completed`, `shelf_return.back`,
`shelf_return.failed`, `shelf_return.pass_failed`.

## gift_unfinished

**Means:** a gift was handed over but the new owner did not get it: the loan is still open
(`status = 'active'`, `give = 1`) more than two days after the handover. The handover tries once,
and the daily reminders sweep retries every such loan, so two days means both failed. The giver
still holds a copy that is theirs on paper, the new owner has nothing in their library, and the
item may be asked for by others meanwhile.

### First look

Counts only, read-only:

```sh
npx --no-install wrangler d1 execute <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
  --command "SELECT COUNT(*) AS stuck, MIN(started_at) AS oldest FROM loans WHERE status = 'active' AND give = 1"
npx --no-install wrangler d1 execute <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
  --command "SELECT l.id, l.copy_id, l.started_at, (SELECT COUNT(*) FROM copies n WHERE n.given_from_loan = l.id) AS new_copies FROM loans l WHERE l.status = 'active' AND l.give = 1 AND l.started_at < unixepoch() - 172800 LIMIT 20"
```

- `new_copies` of 1 on an open loan means the transfer half happened: stop and bring a person in.
- Logs, filter `$metadata.service` = `<slug>-core`: `give.failed` (carries the loan id and the
  error) and `give.sweep_failed`. A `give.completed` for the same loan id means it finished after
  all; the check clears on its next run.
- `job_status` for the reminders job: if it is missing or failing, the sweep is not running
  ([job-missed.md](job-missed.md)).

### Safe now

- Re-run the reminders job (it retries every open gift) and then the check. Nothing else.
- A moderator may finish a loan by marking it returned, from **Moderation**, only once the cause is
  known and `new_copies` is 0. That ends the loan without the gift; the giver keeps the item and
  must be told.
- Never change ownership by hand: no editing `copies.owner_id`, no inserting a copy for the new
  owner. The transfer is one batch in `give()` and is safe to retry; by-hand writes are not.

## gift_not_back

**Means:** a given item is past its date (`paused_until`) by more than two days but is not back on
the library shelf. It stays paused; neighbours waiting for it are not offered it, and its owner was
promised it would go back.

### First look

```sh
npx --no-install wrangler d1 execute <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
  --command "SELECT COUNT(*) AS late, MIN(paused_until) AS oldest FROM copies WHERE paused_until IS NOT NULL AND paused_until < unixepoch() - 172800 AND state != 'retired'"
```

- Logs: `shelf_return.failed` (one copy, carries its id), `shelf_return.pass_failed` (the whole
  daily pass), `shelf_return.back` (what it did). The pass takes 200 copies at a time; a backlog
  beyond that clears over the days that follow.
- `job_status` for the reminders job, as above.

### Safe now

- Re-run the reminders job and then the check. The flip is guarded, so a repeat sends one notice.
- Do not edit `lending` or `paused_until` by hand. A copy paused by its owner's own choice has a
  date too: read `lending` and `pause_extensions` before deciding it is late.

## Fix prompt notes

Add after step 1: "Find why the transfer in `give()` (services/core/src/gifts.ts) or the daily
pass `returnGivenToShelf` threw for these ids, from the `give.failed` or `shelf_return.failed`
events. Add a test that gives the same state to `give()` or the pass and expects it to finish.
`give()` is one batch and safe to call again; keep it so."
