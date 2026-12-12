# @cdl/web

The library web app: what members see at a library's address. It is Next.js App Router, run on
Vite through [vinext](https://github.com/cloudflare/vinext), and deployed as one Cloudflare Worker
per library. It holds no data of its own: every page and action calls core's `/v1` API over the
`CORE` service binding.

## Run

From the repository root:

- `npm run dev` starts the API, the MCP server and this app together (web on :3000).
- `npm run dev:web` runs this app alone, against an API already on :8787.

Do not deploy from here. `npm run deploy -- <library|all> web` at the root builds the app once per
library from a config written for it (`CDL_WRANGLER_CONFIG=<config> vinext build`) and deploys the
result, bindings included, with `vinext-cloudflare deploy --skip-build --config dist/server/wrangler.json`.

## Map

```
app/                 routes (server components by default); also icons, manifest, robots.txt, llms.txt
app/api/             form targets: call core, then redirect (lib/form-reply.ts); v1/[...path] is the bearer-only API proxy
app/admin/           moderation and library settings
app/*.tsx            small client components: filters, pickers, menus, guards
lib/i18n.ts          the door to the words (strings, pages), and the strings the app assembles
lib/__records__/     every string and long page as members read it today; a test fails when one changes
lib/                 session, core client, library settings, maps, images, helpers
proxy.ts             runs before every page and form target: see "How a request travels"
worker.ts            the Worker's entry: Markdown, not-found and edge-cache layers around the app
public/              service worker (push only), setup screenshots
e2e/                 Playwright: phone, desktop and things projects; axe in both languages
```

## How a request travels

`worker.ts` wraps vinext's own Worker in three layers, outermost first. Each one answers the
requests it can and passes the rest inward.

```mermaid
flowchart TD
  request([A request]) --> markdown{Prefers Markdown?}
  markdown -- yes --> md["lib/markdown.ts<br/>Markdown, in English.<br/>Nothing of a member's"]
  markdown -- no --> known{An address the app has?}
  known -- no --> missing["lib/not-found-page.ts<br/>the not-found page, from memory"]
  known -- yes --> cached{"A stranger's visit to the shelves,<br/>kept at the edge?"}
  cached -- yes --> copy["lib/edge-cache.ts<br/>the edge's copy, up to an hour old"]
  cached -- no --> proxy[proxy.ts]
  proxy --> page["A page in app/, or a form target in app/api/"]
  page -- "CORE binding, the session cookie as a bearer token" --> core[(core /v1)]
```

`proxy.ts` runs before every page and form target. In order, it:

1. refuses the `workers.dev` address, and a change sent from another site (the `Origin` check);
2. settles the language: `?lang=` if the library offers it, else the reader's cookie, else the
   library's own;
3. puts remembered filters back on the shelves, with a redirect;
4. makes the nonce and the Content-Security-Policy, and hands a secret shown once
   (`lib/shown-once.ts`) to this page view only;
5. adds the security headers, `noindex`, and lets the edge keep the shelves for a visit with no
   cookie.

## How a form travels

Every action is a `<form method="post">` to a route under `app/api/`. The route calls core and
answers with a redirect; the page it lands on reads the outcome from the query string
(`?saved=1`, `?error=1`). `lib/form-reply.ts` holds the three answers a route gives.

```mermaid
sequenceDiagram
  participant B as Browser
  participant R as app/api/…/route.ts
  participant C as core /v1
  B->>R: POST the form
  R->>C: the same change, as JSON
  C-->>R: a status
  alt core answered as expected
    R-->>B: 303 to the done page
  else the session is gone (401)
    R-->>B: 303 to /login
  else anything else
    R-->>B: 303 to the page, with ?error=
  end
  B->>R: GET the page it was sent to
```

| The route answers with                    | When                                                                    |
| ----------------------------------------- | ----------------------------------------------------------------------- |
| `settled(status, expected, done, failed)` | The usual case: one call to core, three places to go.                   |
| `seeOther(location, headers?)`            | Anything else that ends in a redirect, with a cookie if it sets one.    |
| `formReply(request, location, ok)`        | A form marked `data-async`: a redirect without scripts, JSON with them. |

A form marked `data-async` is sent in the background by `app/async-forms.tsx`, with the header
`x-cdl-form: background`; the page stays where it is and fetches its data again. Without scripts
the same form is an ordinary one.

## Rules of the house

- **Works without JavaScript.** Filters are links and actions are `<form method="post">`. Scripts
  only make them quicker. The cover and photo pickers are the exceptions.
- **Server first.** Client components are leaves. A constant a server component needs goes in `lib/`,
  not in a `"use client"` file.
- **Logical CSS only.** `margin-inline-start`, not `margin-left`; never `[dir="rtl"]`. User text goes
  in `<bdi>` or `dir="auto"`. See `packages/design/frontend-conventions.md`.
- **Tokens, not colours.** Every colour, radius and the font come from
  `packages/design/tokens.css`. Principles are in `packages/design/README.md`.
- **Words.** Every string is in `packages/languages/src/<language>/web.ts`, in both languages; a
  things library overrides wording in `things.ts` beside it, and the long pages' prose is in
  `pages.ts`. Server code gets them from `strings(locale)` and `pages(locale)` in `lib/i18n.ts`;
  `lib/i18n.ts` branches on no language, and no `"use client"` file brings in words.
- **Traits, not types.** Ask `traits(type).sets`, not `type === "things"`.
- **Required fields** carry `required`; the label gets its asterisk from CSS.

## Test

```sh
npm t                          # vitest for lib/
npm run test:e2e               # Playwright; starts the stack if it is not running
npx playwright test e2e/loans.spec.ts --project=phone
```

The `setup` project signs Sam in once; every other project reuses that session. The `things`
project runs last: it switches the local library to things, and back to books when it is done. To
choose what the local library lends between runs, use `npm run library:things` or
`npm run library:books` at the root.
