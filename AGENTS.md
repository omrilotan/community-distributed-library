# AGENTS.md

Rules for coding agents working in this repository. People start at [README.md](README.md) and
[CONTRIBUTING.md](CONTRIBUTING.md); both apply to you too.

## What this is

One codebase that runs any number of neighbourhood lending libraries. Each library is its own
deployment on Cloudflare (five Workers: notify, convo, core, mcp, web), with its own members, data
and address, plus a few Workers every library shares (metadata, reports, landing, ops). The
person who runs libraries is the **operator**; their list of libraries is the manifest,
`libraries.json`, which is not in git. npm workspaces; Node version in `.nvmrc`. The repository is
**public**.

## Commands

| Command                                         | When                                                                                             |
| ----------------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `npm i`                                         | After pulling, or when a dependency changes. There is a lockfile; CI uses `npm ci`.              |
| `npm run dev`                                   | Local stack: migrations, then API :8787, MCP :8788, web :3000.                                   |
| `npm run db:seed`                               | Once, after `npm run dev` has made the databases: `dana@example.com` (admin), `sam@example.com`. |
| `npm t`                                         | Every suite. Run before you say a change is done.                                                |
| `npm t -w @cdl/<name> -- <file>`                | One workspace, files matching a name (vitest).                                                   |
| `npm run test:e2e -w @cdl/web`                  | Playwright, when a page changes. Needs the local stack (it starts one if none is running).       |
| `npm run types`                                 | Once after cloning, and when a Worker's bindings change: the types the type check needs.         |
| `npm run typecheck`                             | Every change to TypeScript.                                                                      |
| `npm run format`                                | Before every commit. `npm run lint` is the same check without writing; CI fails on a diff.       |
| `npm run build`                                 | When a build could break: the web app, the landing page (`-w @cdl/landing`), contracts.          |
| `npm run languages`                             | How much of each language is translated, and every string that is missing.                       |
| `npm run check:libraries`                       | When `scripts/libraries.mjs`, `libraries.example.json` or a `wrangler.jsonc` changes.            |
| `npm run deploy`, `provision`, `ops`, `observe` | **Production. Never without the owner's go-ahead.** See [Deploys](#deploys).                     |

More local commands (switching books and things, pulling a database down, giving a role) are in
[CONTRIBUTING.md](CONTRIBUTING.md#1-set-up).

## Where things live

| Path                                 | What                                                                                 |
| ------------------------------------ | ------------------------------------------------------------------------------------ |
| `services/core/`                     | System of record and the `/v1` API. The only way to data; everything else calls it.  |
| `services/core/migrations/`          | Database changes. Add a file; never edit one that has shipped.                       |
| `services/core/src/checks.ts`        | Expectations: one count that should be 0 each.                                       |
| `packages/contracts/`                | Zod schemas, the OpenAPI document (`src/openapi.ts`), library types, `log`.          |
| `packages/tools/`                    | The assistant tools, one list for MCP and WebMCP.                                    |
| `packages/languages/src/<language>/` | Every word a member reads, on a page or in an email, one folder per language.        |
| `packages/design/`                   | Tokens, principles, [frontend conventions](packages/design/frontend-conventions.md). |
| `scripts/`                           | Manifest handling (`libraries.mjs`), provision, deploy, checks, dev, probe.          |
| `docs/runbooks/`                     | One page per alert, and the [Bounds](docs/runbooks/README.md#bounds).                |
| `.claude/skills/`                    | The operator skills, shipped as the `community-library` plugin.                      |

The full map is in [README.md](README.md#layout). How the parts fit, in pictures, and which pairs
of files must change together: [docs/architecture.md](docs/architecture.md).

## Testing

- Test first. A fix starts with a test that fails without it, in the existing test file for that
  module.
- Suites: vitest in every service and `apps/web/lib`; core runs in workerd against a migrated D1.
  `node --test` for `scripts/test/` and `apps/landing`. Playwright for pages, in both languages, on
  phone and desktop, with axe.
- `npm t` also runs `scripts/check-hosts.mjs` (no Worker on `workers.dev` or a preview URL) and
  `scripts/check-logs.mjs` (no bare `console.*`; every runbook an alert names exists).
- The browser tests leave the local library lending books; `npm run library:things` puts it back.
- A change to the landing page: `npm run build -w @cdl/landing` and `npm t -w @cdl/landing`.

## Never in git

The repository is public. None of these go in code, tests, docs, commit messages or PR text:

- library slugs and hosts, Worker names of a real library
- production ids: Issue, version, trace, ray
- anything about a member or a requester
- `libraries.json`, `.env`, `.keys/`, `wrangler.<slug>.json`, `docs/incidents/` (git ignores them;
  keep it that way)

Use `our-street` and `example.org` in examples. Evidence goes in the incident record.

## Expectations

Every change to what a library does for someone ships with an expectation (skill:
production-expectations). [docs/expectations.md](docs/expectations.md) is the record.

- They live in: `services/core/src/checks.ts`, one count that should be 0 each.
- They run: every 15 minutes per library, from core's every-minute cron (`runChecks`).
- A failure goes to: a critical check logs `check.failed <name>` → Workers Issues → the ops relay
  → email to the library's admins and the operator. Others go to the weekly digest.
- Owner: `owner` in the manifest (`libraries.json`, not in git), told of every failure by email.
- The record: `docs/expectations.md`. Incident records: `docs/incidents/`, not in git.
- Never in git: library slugs and hosts, Worker names, production ids (Issue, version, trace,
  ray) and anything about a requester. The repo is public; these go in the incident record.
- Release ids and times come from: the Worker version id (`version` in every log event) and
  **Workers & Pages → Deployments**.
- Switches: none but the release; roll the Worker back.
- An alert is acknowledged by: its Workers Issue staying open (it emails on the first occurrence
  only); resolving it re-arms it.
- The owner looks first at: their inbox (`owner.email`).
- On call: nobody. An agent does only what `docs/runbooks/README.md` (Bounds) allows.
- Never stored or logged: names, emails, meeting places, message text, search terms. Ids and counts
  only.
- Not set up yet: first runs recorded by hand; a way to acknowledge in the ops store.

## Runbooks and alerts

Reached by an alert, you work within the [Bounds](docs/runbooks/README.md#bounds) and nothing
wider:

- **Alone:** the runbook's "Safe now"; roll back the one Worker the evidence names; re-run a job or
  check; read logs, traces and counts; open a draft PR with a failing test; write the incident
  record.
- **Ask first:** any deploy; any change to production data; anything that cannot be undone.
- **Bring a person in:** still failing after one repair; no evidence explains it.
- No trace, no fix: without a log line, trace or check value, stop and say so. Never edit the check
  that alerted you, and never widen the bounds yourself.

## Deploys

- **Never deploy, push or provision without the owner's go-ahead.** CI never deploys.
- Release order: `npm run deploy -- shared` first (every library's core binds to the shared book
  lookup), then one library (staging, or the first in the manifest), check it, then
  `npm run deploy -- all`, check again. Details: [docs/self-hosting.md](docs/self-hosting.md#deploys-in-detail).
- Load credentials in the command that needs them: `set -a; . ./.env; set +a; …`. Never print
  `.env` or anything in `.keys/`.
- For operator work, use the plugin skills below rather than improvising.

## Privacy

- Log through `log` from `@cdl/contracts`, never `console.*`. Events carry ids and counts only.
- Never store or log names, emails, meeting places, message text or search terms.
- A member's area is a ~300 m cell; maps draw circles, never pins. The meeting place is shown only
  to the borrower of an agreed handoff.
- Loan threads are deleted 90 days after a loan closes (`threads_past_purge` checks it).
- When a tool or query returns member data, show counts, not rows.

## Words and layout

- Every user-facing string goes in `packages/languages/src/en/web.ts` **and** `he/web.ts` (the type
  check fails when Hebrew lacks one). If a library of things would say it differently, add the
  override in `things.ts` beside each. Prose for a long page goes in `pages.ts`.
- The words of an email or a notification go in `emails.ts` in the same folders, one entry per
  kind of message. `services/notify/src/templates.ts` holds what a message is made of (fields,
  link, HTML) and no words. A message is sent whole in one language: the reader's, or English.
  After a deliberate change of wording: `npm t -w @cdl/notify -- emails-record -u`.
- A language is built when it has a folder, a line in `packages/languages/src/index.ts` and its
  code in `codes.ts` (a test fails when the two differ). Contracts, core and `scripts/` import
  `@cdl/languages/codes` only, never the words. A library's admin ticks which built languages it
  offers; what is stored is settled against what is built on every read (`settle`, `speak`), so a
  language that is dropped never fails a page or an email.
- To add a language, follow [CONTRIBUTING.md](CONTRIBUTING.md#add-a-language) step by step: a
  folder `packages/languages/src/<code>/` with `meta.ts`, `web.ts` (typed `Loose<Web>`, only what
  is translated) and `index.ts`; the folder under `partial` in `src/index.ts`; the code at the
  end of `codes` in `codes.ts`; `npm run languages` for what is left; `npm run typecheck` and
  `npm t`, and commit the record files the first run writes (with `CI` set, the three `-u`
  commands write them). Nothing else names a language: if the type check or a test outside the
  language's own folder fails, that code is wrong, not the language. Say so; do not bend the
  language to fit it.
- Never add a `locale === "he"`, or name a language anywhere in `apps/web` (a test checks): a
  language is a folder, not a branch. Its
  name, direction and script come from `languageName`, `direction` and `meta.ts`. Where the app must decide
  which wording a state calls for, the decision goes in `helpers()` in `apps/web/lib/i18n.ts`, once,
  and each wording is an entry in the language folders.
- A tag's labels are keyed by language code (`labels`, migration 0018); a moderator writes one per
  language the library offers. A page never chooses between them: `vocabulary()` and `named()`
  (`apps/web/lib/tag-names.ts`) give every tag and group its one `label` for the reader. The tags
  every library starts with are named in each language folder's `tags.ts`.
- Pages get words from `strings(locale)` and `pages(locale)` in `apps/web/lib/i18n.ts`, on the
  server. A `"use client"` file never imports them (a test checks): pass it the strings it needs.
- After a deliberate change of wording, record it: `npm t -w @cdl/web -- strings-record -u`, or
  `pages-record -u` for a long page. The browser tests keep the long pages' text too: delete the
  page's files under `apps/web/e2e/fixtures/words/` and run `RECORD=1 npm run test:e2e -w @cdl/web`.
- A request that prefers Markdown gets Markdown, in English, chosen in the Worker before any page
  runs (`apps/web/lib/markdown.ts`). A new folder under `apps/web/app` is given its kind there
  (a test fails until it is): what anybody may read, a page for a person, or a page for
  members. Nothing of a member's ever goes into a Markdown answer.
- Ask `traits(type)`, not `type === "things"`.
- CSS: logical properties only (`margin-inline-start`, `inset-inline-end`, `text-align: start`);
  never `[dir="rtl"]`. User text in `<bdi>` or `dir="auto"`.
- Colours, radii and the font come from `packages/design/tokens.css`.
- Pages work without scripts: filters are links, actions are forms.
- Plain, short sentences, British spelling. No ratings, reviews or stars anywhere.

## Commits

One change per commit. Subject: one plain sentence saying what changes for members or operators,
no prefix. Body when the reason is not obvious. Add the trailers your harness asks for.

## Plugin skills

The skills are in `.claude/skills/`. The folder `.claude/` is the `community-library` plugin: its
manifest is `.claude/.claude-plugin/plugin.json`, and the repository's
`.claude-plugin/marketplace.json` points at it. The skills serve operators, most of whom are not
developers. Use them when the request matches:

| Skill               | When                                                                  |
| ------------------- | --------------------------------------------------------------------- |
| `open-a-library`    | Someone wants to run, host or set up a library, or another one.       |
| `update-libraries`  | Update, upgrade, redeploy or release their libraries.                 |
| `library-status`    | "How are my libraries?", "is anything wrong?", "did the backups run?" |
| `handle-alert`      | An alert email, a probe issue, or alert text pasted in.               |
| `make-admin`        | Give someone a role, or someone is locked out.                        |
| `restore-a-library` | Data lost, deleted or broken by mistake.                              |

When you change a skill, keep `claude plugin validate .` and
`claude plugin validate .claude --profile directory` passing. Nothing but the skills, the manifest,
the icon, a README, the privacy page and the licence goes in `.claude/`: the plugin directory takes
that folder whole, and refuses a file over 5 MiB. A skill never fetches code (`git clone`,
`git pull`, `npm i`, a download): it gives the person the line to run, and runs only what their
copy of the code already holds. Whatever a skill runs or reaches is named in `.claude/README.md`
and `.claude/PRIVACY.md`.
