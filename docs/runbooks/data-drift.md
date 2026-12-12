# Data drift

**From:** the weekly digest and the ops tools: `copy_loan_mismatch` (a copy on loan with no active
loan, or shelved while lent), `loan_no_handoff` (a loan agreed two weeks ago with no handover
proposed), `languages_not_built` or `tag_label_missing` (both below).

**Means** (the first two): a request answered 200 but changed only half of what it should have.
Members may see a book as out when it is home, or wait on a loan nobody can hand over.
`languages_not_built` and `tag_label_missing` are different kinds of drift and have their own
sections below; the first look, the safe step and the fix prompt notes here are not for them.

## First look

```sh
npx --no-install wrangler d1 execute <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
  --command "SELECT c.id, c.state, (SELECT GROUP_CONCAT(l.status) FROM loans l WHERE l.copy_id = c.id) FROM copies c WHERE c.state = 'on_loan' AND c.quantity = 1 AND NOT EXISTS (SELECT 1 FROM loans l WHERE l.copy_id = c.id AND l.status = 'active')"
```

- `moderation_log` and `events` for the copy or loan: which action left it so.

## Safe now

- A moderator can close a loan or mark a copy from **Moderation**; do it only once the cause is
  known, so the evidence stays.

## `languages_not_built`

**Means:** the library's settings name a language this release does not build, or a default it
does not offer. Nothing fails: pages and emails use the languages that are built, the library's
default, then English. Members are offered fewer languages than the admin chose.

**First look:** which languages the release builds (`packages/languages/src/codes.ts`), and what
the library stored:

```sh
npx --no-install wrangler d1 execute <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
  --command "SELECT languages_offered, language_default FROM communities"
```

**Usual cause:** a release that dropped a language (a fork that keeps fewer), or a roll back to
a release from before a language was added.

**Safe now:** nothing to do for members. If the language should be there, the fix is the
release, not the data: release the version that builds it and the check clears. If the language
is gone for good, the admin saving **Moderation › Settings** stores only what is built and clears
the check; that removes the tick for the missing language (its words are kept), so it has to be
ticked again if the language ever returns.

**Fix prompt:** none of the notes below apply. Compare `packages/languages/src/codes.ts` at the
released version with what the library stored, and say which of the two is wrong.

## `tag_label_missing`

**Means:** a tag or a tag group has no label that can be read (`labels` is empty, not JSON, or
holds no text), or its `labels` say something else than the old column for the same language
(`label_en`, `label_he`). Nothing is blank for members: a page that cannot read `labels` shows
the old columns. But a rename may not have reached every reader.

**First look:** which rows, and why each is counted. Ids only; a label is a word a moderator
wrote, so do not paste the rows anywhere.

```sh
npx --no-install wrangler d1 execute <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
  --command "SELECT kind, id, why FROM (SELECT 'tag' AS kind, slug AS id, CASE WHEN labels IS NULL THEN 'none' WHEN NOT json_valid(labels) THEN 'not json' WHEN json_type(labels) != 'object' THEN 'not an object' WHEN NOT EXISTS (SELECT 1 FROM json_each(labels) WHERE type = 'text' AND value != '') THEN 'empty' WHEN json_extract(labels, '$.en') IS NOT NULL AND json_extract(labels, '$.en') != label_en THEN 'en out of step' WHEN json_extract(labels, '$.he') IS NOT NULL AND json_extract(labels, '$.he') != label_he THEN 'he out of step' END AS why FROM tags UNION ALL SELECT 'group', id, CASE WHEN labels IS NULL THEN 'none' WHEN NOT json_valid(labels) THEN 'not json' WHEN json_type(labels) != 'object' THEN 'not an object' WHEN NOT EXISTS (SELECT 1 FROM json_each(labels) WHERE type = 'text' AND value != '') THEN 'empty' WHEN json_extract(labels, '$.en') IS NOT NULL AND json_extract(labels, '$.en') != label_en THEN 'en out of step' WHEN json_extract(labels, '$.he') IS NOT NULL AND json_extract(labels, '$.he') != label_he THEN 'he out of step' END FROM tag_namespaces) WHERE why IS NOT NULL"
```

It lists exactly the rows the check counts. A tag with a label in one language only is whole,
and is not listed.

**Usual cause:** the triggers of migration 0018 are gone (`SELECT name FROM sqlite_master WHERE
type = 'trigger'` should list four), so a write by an older release left `labels` behind; or a
row was edited by hand.

**Safe now:** nothing to do for members. A moderator saving the tag again on **Moderation ›
Tags** writes its labels whole and clears it. Rewriting `labels` from the old columns in the
database is a change to production data: ask the owner first.

**Fix prompt:** none of the notes below apply. Say which rows the check counts and whether the
four triggers exist; do not edit the check.

## Fix prompt notes

Add after step 1: "Find the handler that changed one table and not the other, from the events and
moderation_log rows of the copy or loan. Add a test that drives that handler and then runs the
check."
