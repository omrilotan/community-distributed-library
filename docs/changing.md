# Changing things

The changes that touch more than one place, each with the files in the order to touch them and
what stops you if you miss one. For people and for coding agents alike. How the parts fit is in
[architecture.md](architecture.md); the house rules are in [AGENTS.md](../AGENTS.md) and
[CONTRIBUTING.md](../CONTRIBUTING.md).

Every change starts with a failing test and ends with `npm run format`, `npm run typecheck` and
`npm t`. "Caught by" below names what fails when a step is missed; **nothing** means only you
will notice, so do not skip it.

## A word a member reads

| Step | Where                                                                 | Caught by                   |
| ---- | --------------------------------------------------------------------- | --------------------------- |
| 1    | `packages/languages/src/en/web.ts`, then the same key in `he/web.ts`  | The type check              |
| 2    | `things.ts` beside each, if a library of things says it differently   | Nothing                     |
| 3    | Record the wording: `npm t -w @cdl/web -- strings-record -u`          | `strings-record` in `npm t` |
| 4    | A long page's prose goes in `pages.ts`; record with `pages-record -u` | `pages-record` in `npm t`   |

Never name a language in `apps/web`, and never bring words into a `"use client"` file: pass it
the strings it needs. Both are tested.

## A page

| Step | Where                                                                         | Caught by                       |
| ---- | ----------------------------------------------------------------------------- | ------------------------------- |
| 1    | A folder under `apps/web/app/` with `page.tsx` (a server component)           |                                 |
| 2    | Its kind in `PAGES`, `apps/web/lib/markdown.ts`: open reading, or for members | `apps/web/lib/markdown.test.ts` |
| 3    | Its words, as above                                                           | The type check                  |
| 4    | A browser test in `apps/web/e2e/`, in both languages                          | Nothing                         |

A page reads its language with `readerLocale()` and its data with `core()` (`apps/web/lib/`).

## A form (something a member does)

| Step | Where                                                                                  | Caught by                        |
| ---- | -------------------------------------------------------------------------------------- | -------------------------------- |
| 1    | The route in core, as [below](#an-api-route)                                           |                                  |
| 2    | `apps/web/app/api/<name>/route.ts`: call core, answer with `settled()` or `seeOther()` |                                  |
| 3    | A `<form method="post">` on the page; the page reads `?saved=1` or `?error=1`          | Nothing: try it with scripts off |

The flow is drawn in [apps/web/README.md](../apps/web/README.md#how-a-form-travels).

## An API route

| Step | Where                                                              | Caught by                              |
| ---- | ------------------------------------------------------------------ | -------------------------------------- |
| 1    | The request and response shapes in `packages/contracts/src/`       | The type check, where both ends use it |
| 2    | The route in `services/core/src/routes-*.ts`, with its scope guard | Its test in the same folder            |
| 3    | Its entry in `packages/contracts/src/openapi.ts`                   | `services/core/src/openapi.test.ts`    |
| 4    | If an assistant should do it too, [a tool](#an-assistant-tool)     | Nothing                                |

## An assistant tool

| Step | Where                                                                                                 | Caught by                          |
| ---- | ----------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 1    | `tool(name, description, input, run)` in `packages/tools/src/member.ts`, `moderator.ts` or `admin.ts` |                                    |
| 2    | Its safety kind in `KINDS`, `packages/tools/src/kinds.ts`                                             | `packages/tools/src/tools.test.ts` |
| 3    | Its name in the list in `README.md`                                                                   | `scripts/test/agreements.test.mjs` |

MCP and the pages (WebMCP) both take the list from `packages/tools`; there is nothing else to
wire. No tool may confirm a handoff: a person has to be there.

## A database change

| Step | Where                                                                    | Caught by                          |
| ---- | ------------------------------------------------------------------------ | ---------------------------------- |
| 1    | A new file in `services/core/migrations/`, the next number. Only add     | Core's tests run on a migrated D1  |
| 2    | An index for every new query a check runs                                | Nothing                            |
| 3    | Never edit a migration that has shipped                                  | Nothing                            |
| 4    | Before the release: `npm run rehearse`, on a copy of each library's data | The update skill stops on a `DIFF` |

`npm run dev` applies migrations locally. The `job_runs` tables in core, convo and ops are one
migration in three places and must stay identical (tested).

## A check (an expectation)

Every change to what a library does for someone ships with one: a count that should be 0.

| Step | Where                                                                            | Caught by                          |
| ---- | -------------------------------------------------------------------------------- | ---------------------------------- |
| 1    | Its name and runbook in `CHECK_RUNBOOKS`, `packages/contracts/src/checks.ts`     | The type check                     |
| 2    | The check in `CHECKS`, `services/core/src/checks.ts`, with a test of its count   | `services/core/src/checks.test.ts` |
| 3    | Its runbook in `docs/runbooks/`, and a row in the table of that folder's README  | `scripts/check-logs.mjs`           |
| 4    | A row in "Expectations in force", `docs/expectations.md`, and the change's entry | `scripts/test/agreements.test.mjs` |
| 5    | After the release: run it against production and write both values in the record | Nothing                            |

A `critical` check emails the admins and the operator; the others go in the weekly digest.

## A scheduled job

| Step | Where                                                                              | Caught by                          |
| ---- | ---------------------------------------------------------------------------------- | ---------------------------------- |
| 1    | `job("name", …)` in `scheduled`, `services/core/src/index.ts`                      |                                    |
| 2    | How long it may go unrun, in `SCHEDULE`, `services/core/src/jobs.ts`               | `scripts/test/agreements.test.mjs` |
| 3    | A new time of day: `triggers.crons` in `services/core/wrangler.jsonc`              | same                               |
| 4    | The timetable in [architecture.md](architecture.md#scheduled-work)                 | same                               |
| 5    | The jobs named in the `job_runs` tool's description, `packages/tools/src/admin.ts` | same                               |

## A message to a member (email and push)

| Step | Where                                                                     | Caught by                         |
| ---- | ------------------------------------------------------------------------- | --------------------------------- |
| 1    | Its kind and fields in `Message`, `packages/contracts/src/notify.ts`      | The type check                    |
| 2    | Its words in `emails.ts`, in `en/` and `he/` of `packages/languages/src/` | The type check                    |
| 3    | Its `case` in `services/notify/src/templates.ts`                          | The type check                    |
| 4    | Record it: `npm t -w @cdl/notify -- emails-record -u`                     | `emails-record` in `npm t`        |
| 5    | Send it from core with `tell()` (`services/core/src/notify.ts`)           | A test of the route that sends it |

The order a member is told in is drawn in [architecture.md](architecture.md#telling-a-member).

## The tour on the website

[/tour](https://community-distributed-library.com/tour) shows one loan on both neighbours' phones.
Its screens are photographs of the real app in a made-up library, and its notifications are written
by the email Worker on every build, so a change to either shows there.

| Step | Where                                                                                           | Caught by                          |
| ---- | ----------------------------------------------------------------------------------------------- | ---------------------------------- |
| 1    | A page of the loan looks different: `npm run tour` (stop `npm run dev` first), then look        | Nothing: the old screens stay      |
| 2    | A message's fields change: `npm run tour` again, so `apps/landing/tour/beats.json` holds them   | `apps/landing/tour.test.js`        |
| 3    | A message's words change: nothing to do, the next build of the website says them                |                                    |
| 4    | A new beat: `apps/landing/tour/story.mjs`, and the screen or message in `tour/capture.mjs`      | `apps/landing/tour.test.js`        |
| 5    | A new drawing: `apps/landing/site/images/tour-<scene>-drawn.jpg` and `.webp`, its size in story | `tour.test.js`, `pictures.test.js` |
| 6    | `npm run build -w @cdl/landing`, and read the page on a phone and on a wide screen              | Nothing                            |

The capture runs its own clean library in `.wrangler/tour`, on the ports of the local stack. Every
member, book and cover in it is invented (`apps/landing/tour/library.sql`, `books.json`, `covers/`).
One number is written over: the count of books on the front page (`BOOKS_SHOWN`), since twelve is
few for a street. A handoff can only be agreed for tomorrow or later, and time cannot pass there, so no screen from
the handover on may show a date.

## A Worker

| Step | Where                                                                                                               | Caught by                          |
| ---- | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------- |
| 1    | Its folder and `wrangler.jsonc`, with `workers_dev` and `preview_urls` off                                          | `scripts/check-hosts.mjs`          |
| 2    | Its place in `SERVICES` or `SHARED_SERVICES`, `scripts/libraries.mjs`, in binding order                             | `scripts/test/agreements.test.mjs` |
| 3    | Logs through `log` from `@cdl/contracts`                                                                            | `scripts/check-logs.mjs`           |
| 4    | The Workers picture and "Who keeps what" in [architecture.md](architecture.md), and the layout table in `README.md` | Nothing                            |

## A language

[CONTRIBUTING.md](../CONTRIBUTING.md#add-a-language), step by step.

## A release

Never without the owner's go-ahead. With the plugin, the `update-libraries` skill; by hand,
[self-hosting.md](self-hosting.md#update). Both follow the same order: check the setup, back up,
rehearse, the shared Workers, one library, then the rest.
