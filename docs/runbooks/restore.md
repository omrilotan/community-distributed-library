# Bring a library's database back

**From:** a person, not an alert: something was deleted or changed by mistake (a member, a shelf,
loans), a bad release damaged data, or the database is gone.

**Means:** a restore puts a library's database back as it was at an earlier moment. Everything
written after that moment is lost from it too: members who joined, books added, loans asked for,
agreed or returned, messages, settings. Weigh that against what was lost.

Restoring is a change to production data: always **ask first** ([Bounds](README.md#bounds)). The
`restore-a-library` skill of the `community-library` plugin walks through this page.

## What there is to restore from

| Source                          | Covers                                          | Restores                                                       |
| ------------------------------- | ----------------------------------------------- | -------------------------------------------------------------- |
| **D1 Time Travel** (Cloudflare) | Any minute in the last 30 days, every database  | In place, to that minute; undoable with the bookmark it prints |
| **Nightly snapshot**            | 03:20 UTC each night, last 30 nights, core only | Into a new database (`d1/<date>.sql` in `<slug>-backups`)      |

Prefer Time Travel. The snapshot is for when Time Travel cannot help: the database was deleted, or
Time Travel fails. A snapshot holds the rows but not the tables
([services/core/src/backup.ts](../../services/core/src/backup.ts)), so it is loaded after the
migrations. A library opened with `--no-backups` has no snapshots.

Each library has two databases: `<slug>-core` (members, items, copies, loans, everything else) and
`<slug>-convo` (the messages on loans). Restore core alone unless messages were lost too; restored
alone, core may lack loans that newer messages refer to. To restore both, use the same moment.

## Before

1. **Pick the moment**: just before the mistake. Ask what happened and when, with the time zone.
2. **Say exactly what will be replaced**: the library, the database(s), the moment, and that every
   change after it is lost. Say what a restore also brings back: emails and loan notices that were
   waiting then may be sent again, and members signed in since may have to sign in again. Covers
   uploaded since stay in storage but may no longer be shown.
3. **Take a fresh copy of the database as it is now**, on your computer, outside the code folder.
   It holds members' details: keep it private and never print it. A snapshot from `take_backup`
   or `POST /api/v1/admin/backup` also works now (it is kept as `d1/<date>T<time>.sql`, beside the
   nightly one, never over it), but a copy on your computer survives whatever happens next.

   ```sh
   set -a; . ./.env; set +a
   mkdir -p ~/cdl-backups && chmod 700 ~/cdl-backups
   npx --no-install wrangler d1 export <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
     --output ~/cdl-backups/<slug>-core-before-restore-$(date -u +%Y%m%dT%H%M%SZ).sql
   ```

   Do the same for `<slug>-convo` (with `convo` in place of `core`) if it is being restored.

4. **Get a yes** for exactly that.

## With Time Travel

```sh
set -a; . ./.env; set +a
CONFIG="$(node scripts/config.mjs <slug> core)"
npx --no-install wrangler d1 time-travel info <slug>-core --timestamp=<RFC 3339 time, e.g. 2026-12-09T14:30:00Z> -c "$CONFIG"
```

It answers with a bookmark for that moment. Check the moment once more with the person, then:

```sh
npx --no-install wrangler d1 time-travel restore <slug>-core --bookmark=<bookmark> -c "$CONFIG"
```

It prints the bookmark of the database just before the restore. Write it down (the incident
record): restoring to it undoes the restore. Convo the same way, with `convo`.

## From a snapshot

Only when Time Travel cannot help.

1. List the snapshots and fetch the chosen one, into the private folder:

   ```sh
   set -a; . ./.env; set +a
   CONFIG="$(node scripts/config.mjs <slug> core)"
   npx --no-install wrangler r2 object get <slug>-backups/d1/<date>.sql --remote -c "$CONFIG" \
     --file ~/cdl-backups/<slug>-snapshot-<date>.sql
   ```

   The dashboard lists them under **R2 → `<slug>-backups` → `d1/`**.

2. Make a new, empty database for it, and note its id:

   ```sh
   npx --no-install wrangler d1 create <slug>-core-<yyyymmdd> -c "$CONFIG"
   ```

3. In `libraries.json`, write down the library's current `databases.core` id in the incident record,
   then replace it with the new id. From here, `scripts/config.mjs` points every command at the new
   database (it keeps the name `<slug>-core` in the config; the id decides).

4. Make its tables, then load the snapshot:

   ```sh
   CONFIG="$(node scripts/config.mjs <slug> core)"
   npx --no-install wrangler d1 migrations apply <slug>-core --remote -c "$CONFIG"
   npx --no-install wrangler d1 execute <slug>-core --remote -c "$CONFIG" --file ~/cdl-backups/<slug>-snapshot-<date>.sql
   ```

5. Point the library at it: `node scripts/deploy.mjs <slug> core`. Until this deploy the library
   keeps using the old database, if there is one.

The old database stays in Cloudflare untouched. Delete it only weeks later, and only when asked.

## After

- `npm run probe`: the library answers, its parts work, no job is late.
- With the ops MCP, `run_check` (with a yes) then `library_health`: no check failing.
- Count the restored tables (counts only) and compare with what the person expects:
  `npx --no-install wrangler d1 execute <slug>-core --remote -c "$CONFIG" --command "SELECT COUNT(*) FROM members"`.
- Ask the person to open the library and see that what was lost is back.
- Write the incident record in `docs/incidents/`: what was lost, the moment, the bookmark or the old
  database id, what was checked. Tell the library's admins what changed for members, if anything
  after the moment was lost.
