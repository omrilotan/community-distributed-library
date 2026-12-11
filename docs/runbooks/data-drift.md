# Data drift

**From:** the weekly digest and the ops tools: `copy_loan_mismatch` (a copy on loan with no active
loan, or shelved while lent), `loan_no_handoff` (a loan agreed two weeks ago with no handover
proposed) or `languages_not_built` (below).

**Means** (the first two): a request answered 200 but changed only half of what it should have.
Members may see a book as out when it is home, or wait on a loan nobody can hand over.
`languages_not_built` is a different kind of drift and has its own section below; the first look,
the safe step and the fix prompt notes here are not for it.

## First look

```sh
npx wrangler d1 execute <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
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
npx wrangler d1 execute <slug>-core --remote -c "$(node scripts/config.mjs <slug> core)" \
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

## Fix prompt notes

Add after step 1: "Find the handler that changed one table and not the other, from the events and
moderation_log rows of the copy or loan. Add a test that drives that handler and then runs the
check."
