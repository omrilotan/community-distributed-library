# Friendlier forms: design

Mockups: the "Friendlier forms: mockups" canvas, artboard C · Combined.

## Why

The owner finds the forms long, the checkboxes small, and the page flat: every
field sits at one level, with labels all the same size. Editing your own copy
(`apps/web/app/shelf/[id]/page.tsx`) is the worst case and goes first.

## Goals

- Group fields under titled sections, so the page has a shape.
- Keep it tight: less scrolling than today on a phone.
- Fold what people rarely change; a folded row shows its current value.
- Every tap target at least 44 px; no bare checkboxes.

## Non-goals

- No change to what a copy does, what core stores or which API calls are made.
- No new fields, no removed fields.

## Anti-goals

- Nothing that stops working without scripts: folds are `<details>`, choices
  are radio buttons, switches are checkboxes styled as switches.
- No `[dir="rtl"]`, no new colours outside `packages/design/tokens.css`, no
  shadows.

## Approaches

- **A · Sections:** titled cards, switch rows, condition as one-tap buttons,
  nothing hidden. Clear, but longer than today.
- **B · Essentials first:** everyday fields on top, lending as one question,
  the rest folded. Shortest, but flat at the top.
- **C · Combined (picked by the owner):** A's cards and switch rows, B's single
  lending question and folds, tighter spacing.

## The design (C)

Edit a copy, on a phone, top to bottom:

1. Head: a smaller cover beside the title and status.
2. **The book** card: title, authors (or a thing's name and quantity), and
   condition as four one-tap buttons (radios). Then folded rows, each showing
   its value: Tags, and for a thing its Details (brand, model, included,
   needs, care, link) and photos.
3. **Note for borrowers**: one folded row on its own, between the two cards,
   showing the note or "None".
4. **Lending** card: one question, four choices as full-width radio rows with
   a short hint each: Lend it, Not for now, Reference only, Give it away.
   Under them, shown only while Lend it is picked: Loan length as a folded
   row showing its value, and "Pass straight to the next reader" as a switch
   row.
5. The pinned Save bar (shipped), then Remove.

### Lending and giving away

Core keeps them as two fields (`lending`, `give_away`); only the form merges
them. The form posts one `lending` value of `lendable`, `gift`, `paused` or
`reference`, and the web handler maps it:

| Picked         | `lending`   | `giveAway` |
| -------------- | ----------- | ---------- |
| Lend it        | `lendable`  | false      |
| Give it away   | `lendable`  | true       |
| Not for now    | `paused`    | unchanged  |
| Reference only | `reference` | unchanged  |

- The current choice shown: `gift` when lendable and given away, else the
  lending value. A paused gift shows "Not for now" and resumes as a gift.
- `lendingWas` keeps its rule: `lending` goes to core only when it changed.
- Loan length and the pass-on switch show only while Lend it is picked, with
  CSS `:has()`. Neither means anything for the other three: a gift is never
  returned or passed on, and a paused or reference copy cannot be asked for.
  Hidden, their values still post unchanged.
- A set (quantity > 1) has no pass-on switch, as today. A locked copy shows
  the choices disabled, with today's hint.

### Shared pieces

New classes in `apps/web/app/globals.css`, for every form to use later:
`form-card` (titled section), `choice-buttons` (segmented radios),
`choice-rows` (radio rows with hints), `fold-row` (a `<details>` whose summary
shows the value), `switch-row` (a checkbox row styled as a switch). Logical
properties only; Hebrew and English.

## Left to the builder

Exact spacing within the tight scale (44 px fields, 12 px gaps), the short
hint wording (English and Hebrew, in `i18n.ts`, things overrides in
`i18n-things.ts`), and which fold opens on load when a field there has an
error. A fold also opens on load when its field is required and empty.

## Later, not in this change

The profile (`/settings`), adding a book, and the library settings move to the
same pieces, one change each.
