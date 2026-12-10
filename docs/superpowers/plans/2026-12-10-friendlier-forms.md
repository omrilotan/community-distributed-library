# Friendlier forms (edit a copy) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Rebuild the edit-a-copy form (`/shelf/[id]`) as grouped cards with folds, one lending question and big tap targets, without changing what a copy does.

**Architecture:** The page keeps one `<form id="copy-edit">` posting to the same handler. A pure module maps the form's single lending choice to core's two fields (`lending`, `giveAway`). New shared CSS classes in `globals.css` carry the look; folds are `<details>`, choices are radios, visibility rules are CSS `:has()`, so nothing needs a script.

**Tech Stack:** vinext (Next.js on Workers), React server components, plain CSS, vitest (`apps/web/lib`), Playwright (`apps/web/e2e`).

**Spec:** `docs/superpowers/specs/2026-12-10-friendlier-forms-design.md`. Mockup: artboard "C · Combined" on the "Friendlier forms: mockups" canvas.

## Global Constraints

- No change to core, its API, or what a copy does. "No expectation: behaviour unchanged" in the report.
- Works without scripts: folds are `<details>`/`<summary>`, choices are `<input type="radio">`, switches are `<input type="checkbox">`. Scripts may only enhance.
- CSS: logical properties only, never `[dir="rtl"]`; colours, radii, font only from `packages/design/tokens.css` variables; no shadows.
- Every user-facing string in `apps/web/lib/i18n.ts` in English **and** Hebrew; things wording in `apps/web/lib/i18n-things.ts` where it mentions books.
- Tap targets at least 44 px tall. Fields 44 px tall, 12 px gap between cards.
- User text in `<bdi>` or `dir="auto"`.
- One change per commit; subject one plain sentence on what changes for members; trailers as the harness asks. Run `npm run format` before each commit.
- Never deploy without the owner's go-ahead.

## Review Focus

1. A paused gift saved with "Not for now" unchanged stays a gift (core `give_away` still 1) and its `paused_until` is untouched.
2. A locked copy (open loan): the lending radios are disabled and post nothing; saving other fields changes neither `lending` nor `giveAway`.
3. An invalid field inside a closed fold (a thing's product link) opens its fold when the form is submitted, instead of failing silently.
4. Hebrew (RTL): fold chevrons, switch knob and radio rows sit on the correct side.
5. A set (quantity > 1) shows no pass-on switch; Loan length still shows under Lend it.

---

### Task 1: One lending choice, mapped to core's two fields

**Files:**

- Create: `apps/web/lib/lending-choice.ts`
- Test: `apps/web/lib/lending-choice.test.ts`
- Modify: `apps/web/app/api/copies/[id]/route.ts` (the `lending` / `giveAway` lines of the PATCH body, ~97-105)

**Interfaces:**

- Produces:
  - `type LendingChoice = "lendable" | "gift" | "paused" | "reference"`
  - `currentChoice(copy: { lending: "lendable" | "paused" | "reference"; giveAway: boolean }): LendingChoice` — `gift` when lendable and given away, else `copy.lending`.
  - `lendingFields(choice: FormDataEntryValue | null, was: FormDataEntryValue | null): { lending?: "lendable" | "paused" | "reference"; giveAway?: boolean }`

- [ ] **Step 1: Write the failing tests** in `lending-choice.test.ts`:

```ts
import { describe, expect, it } from "vitest";
import { currentChoice, lendingFields } from "./lending-choice.ts";

describe("currentChoice", () => {
  it("is a gift when lendable and given away", () =>
    expect(currentChoice({ lending: "lendable", giveAway: true })).toBe(
      "gift",
    ));
  it("is the lending value otherwise", () => {
    expect(currentChoice({ lending: "lendable", giveAway: false })).toBe(
      "lendable",
    );
    expect(currentChoice({ lending: "paused", giveAway: true })).toBe("paused");
    expect(currentChoice({ lending: "reference", giveAway: true })).toBe(
      "reference",
    );
  });
});

describe("lendingFields", () => {
  it("sends nothing when nothing was picked (a locked copy)", () =>
    expect(lendingFields(null, "lendable")).toEqual({}));
  it("sends nothing for an unknown value", () =>
    expect(lendingFields("borrowed", "lendable")).toEqual({}));
  it("turns a gift back into a plain loan without resending lending", () =>
    expect(lendingFields("lendable", "gift")).toEqual({ giveAway: false }));
  it("makes a lendable copy a gift without resending lending", () =>
    expect(lendingFields("gift", "lendable")).toEqual({ giveAway: true }));
  it("pauses a gift and keeps it a gift", () =>
    expect(lendingFields("paused", "gift")).toEqual({ lending: "paused" }));
  it("leaves an unchanged paused gift alone", () =>
    expect(lendingFields("paused", "paused")).toEqual({}));
  it("resumes a paused copy as a gift", () =>
    expect(lendingFields("gift", "paused")).toEqual({
      lending: "lendable",
      giveAway: true,
    }));
  it("makes it reference only and leaves the gift flag", () =>
    expect(lendingFields("reference", "lendable")).toEqual({
      lending: "reference",
    }));
});
```

- [ ] **Step 2: Run, expect FAIL** (module missing): `npm t -w @cdl/web -- lending-choice`
- [ ] **Step 3: Implement** `lending-choice.ts`. Rule: `lending` is sent only when `lendingOf(choice) !== lendingOf(was)` (where `lendingOf("gift") = "lendable"`), because an unchanged `paused` on a given item reads to core as keeping it. `giveAway` is sent only for `gift` (true) and `lendable` (false), and only when it differs from what `was` implies (`was === "gift"`); paused and reference never send it. Comment the why in one line each.
- [ ] **Step 4: Run, expect PASS:** `npm t -w @cdl/web -- lending-choice`
- [ ] **Step 5: Wire the handler.** In `route.ts` replace the `lending` constant, the `...(lending && lending !== form.get("lendingWas") ? { lending } : {})` spread and the `giveAway: form.get("giveAway") === "on"` line with `...lendingFields(form.get("lending"), form.get("lendingWas"))`. The page still posts the old `<select name="lending">` and `giveAway` checkbox until Task 3; to keep it working in between, accept a legacy post: when `form.get("giveAway") === "on"` and the choice is `lendable`, treat the choice as `gift`. Delete that legacy branch in Task 3.
- [ ] **Step 6:** `npm run typecheck -w @cdl/web`; `npx playwright test e2e/gifts.spec.ts e2e/copy-edit.spec.ts` from `apps/web` (local stack starts itself). Expected: pass.
- [ ] **Step 7: Commit:** "Saving a book's lending goes through one choice, ready for the new form".

### Task 2: Shared form pieces, and folds that open for a wrong field

**Files:**

- Modify: `apps/web/app/globals.css` (new block after `.save-bar` rules)
- Modify: `apps/web/app/form-guard.tsx`
- Test: `apps/web/e2e/copy-edit.spec.ts` (fold test lands in Task 3, where a fold exists)

**Interfaces:**

- Produces CSS classes (markup shapes Task 3 uses):
  - `.form-card` — `<section class="form-card"><h2>…</h2>…</section>`: `--surface` background, 1px `--line` border, `--radius`, padding 14px, `display:flex; flex-direction:column; gap:12px`; `h2` 1.0625rem bold, margin 0. Field labels inside a card: 0.8125rem, weight 500, `--muted`, margin-block-end 4px. Inputs and selects inside: `block-size: 44px`.
  - `.form-cards` — wrapper stack, gap 12px.
  - `.choice-buttons` — `<fieldset class="choice-buttons"><legend>…</legend><label><input type="radio" …><span>Good</span></label>…</fieldset>`: equal columns, joined with 1px `--line-strong` borders, 44px tall; the radio visually hidden (still focusable); checked = `--accent-soft` background, `--accent` text, bold; `:focus-visible` ring on the label via `:has(:focus-visible)`.
  - `.choice-rows` — `<fieldset class="choice-rows"><legend>…</legend><label><input type="radio"><span class="choice-name">…</span><span class="choice-hint">…</span></label>…</fieldset>`: each label a 48px-min row, gap 6px between rows, 1px `--line-strong` border, `--radius-sm`; checked row 2px `--accent` border; real radio 20px, `accent-color: var(--accent)`; hint `margin-inline-start: auto`, 0.8125rem `--muted`.
  - `.fold-row` — `<details class="fold-row"><summary><span>Tags</span><span class="fold-value">…</span></summary><div class="fold-body">…</div></details>`: summary 52px-min, full width, border-block-start 1px `--line`, value `margin-inline-start:auto`, `--muted`, one line with ellipsis; chevron drawn in CSS (`::after`, rotates when `[open]`); default marker hidden.
  - `.switch-row` — `<label class="switch-row"><span>…</span><input type="checkbox" role="switch" …></label>`: 52px-min row, the checkbox restyled as a 44×26 switch with `appearance:none`, knob placed with `inset-inline-start`, checked = `--accent`.
  - `.lend-only` — hidden unless its card has `input[name="lending"][value="lendable"]:checked`: `.form-card .lend-only{display:none}` and `.form-card:has(input[name="lending"][value="lendable"]:checked) .lend-only{display:block}`.
  - `.card-rows` — puts fold and switch rows edge to edge at a card's foot (`margin: 0 -14px -14px`).
- Produces in `form-guard.tsx`: a capture-phase `invalid` listener on `document` that sets `open` on every `<details>` ancestor of the invalid control, so the browser can focus it.

- [ ] **Step 1:** Add the CSS block, each class with a one-line comment in the file's style (what it is, where it is used). Dark scheme needs nothing extra if only token variables are used; check by reading `tokens.css`'s dark block.
- [ ] **Step 2:** Add the `invalid` listener in `FormGuard`'s `useEffect` (and remove it in its cleanup).
- [ ] **Step 3:** `npm run build -w @cdl/web`, `npm run typecheck -w @cdl/web`. Expected: pass (classes are unused until Task 3).
- [ ] **Step 4: Commit:** "Forms get shared pieces for cards, choices, folds and switches".

### Task 3: The edit-a-copy page in cards

**Files:**

- Modify: `apps/web/app/shelf/[id]/page.tsx` (the `<form id="copy-edit">` body, ~200-400)
- Modify: `apps/web/lib/i18n.ts`, `apps/web/lib/i18n-things.ts`
- Modify: `apps/web/app/api/copies/[id]/route.ts` (drop Task 1's legacy branch)
- Test: `apps/web/e2e/copy-edit.spec.ts`, `apps/web/e2e/gifts.spec.ts:277-280`, `apps/web/e2e/book-cover.spec.ts:100-112`

**Interfaces:**

- Consumes: `currentChoice` (Task 1); the classes of Task 2.
- Produces: form fields posted with the same names as today (`title`, `authors`, `condition`, `loanDays`, `note`, `relayAllowed`, `tags`, `workId`, the thing fields), plus `lending` now one of `lendable|gift|paused|reference` and `lendingWas` = `currentChoice(copy)`. No `giveAway` field any more.

New strings (English / Hebrew; things override in brackets):

| key                                       | en                             | he                          |
| ----------------------------------------- | ------------------------------ | --------------------------- |
| `cardBook`                                | The book [things: The item]    | הספר [things: הפריט]        |
| `cardLending`                             | Lending                        | השאלה                       |
| `choiceLend` / `choiceLendHint`           | Lend it / neighbours can ask   | להשאיל / שכנים יכולים לבקש  |
| `choicePaused` / `choicePausedHint`       | Not for now / listed, not lent | לא כרגע / ברשימה, לא מושאל  |
| `choiceReference` / `choiceReferenceHint` | Reference only / never lent    | לעיון בלבד / לעולם לא מושאל |
| `choiceGift` / `choiceGiftHint`           | Give it away / they keep it    | למסירה / נשאר אצלם          |
| `noteForBorrowers`                        | Note for borrowers             | הערה לשואלים                |
| `foldNone`                                | None                           | אין                         |
| `loanLength`                              | Loan length                    | משך השאלה                   |
| `loanLengthDays`                          | `(n: number) => \`${n} days\`` | `(n) => \`${n} ימים\``      |

Match the Hebrew to the file's existing register (plural "you", as in `loanDaysYours`); adjust wording only where it reads wrong there.

Layout inside the form, top to bottom (mockup C):

1. `form-key` (as today, only when title is editable).
2. `.form-cards` holding:
   - **The book** card: title and authors (books, when `copy.editable.details`; else today's `editionSharedHint`), or for things: name and quantity. Condition as `.choice-buttons` (`name="condition"`, values `new|good|worn|fragile`, labels `t.conditionName(v)`, checked = `copy.condition`). Then `.card-rows` with folds: **Tags** (value: first two selected tag labels for `locale`, then `+N`, or `foldNone`; body: the existing `TagPicker`); for things also **Photos** (value: kept photo count, e.g. `2 / 4`; body: today's `PhotosPicker` fieldset) and **Details** (value: brand and model joined, or `foldNone`; body: today's detail fields and product link).
   - **Note for borrowers**: a lone `.fold-row` in its own `.form-card` with no heading (value: the note, or `foldNone`; body: today's note input, `id="note"`).
   - **Lending** card: `.choice-rows` (`name="lending"`, four choices in order Lend it, Not for now, Reference only, Give it away; checked = `currentChoice(copy)`; all `disabled={locked}`), `copyLockedHint` under it when locked, hidden `lendingWas`. Then `.card-rows.lend-only` with a **Loan length** fold (value: `loanLengthDays(copy.loanDays)` or today's placeholder text `loanDaysYours`/`loanDaysLibrary`; body: today's `#loanDays` input) and, unless `copy.quantity > 1`, the **Pass straight to the next reader** `.switch-row` (`name="relayAllowed"`).
3. The `.save-bar` (unchanged), then Remove (unchanged).

The gift-pause callout above the form stays as it is. `lendingPolicy`, `lendingLendable`, `lendingPaused`, `lendingReference`, `giveAwayLabel`, `giveAwayHint`, `relay`, `note`, `loanDays` keys: remove only those no other file uses (grep first).

- [ ] **Step 1: Write the failing e2e tests** in `copy-edit.spec.ts` (keep the existing test, changing its `#note` fill to open the Note fold first):

```ts
test("groups the form under The book and Lending", async ({ page }) => {
  await page.goto(`/shelf/${copyId}`);
  await expect(page.locator("#copy-edit .form-card h2")).toHaveText([
    "The book",
    "Lending",
  ]);
});

test("every choice and switch is a big target", async ({ page }) => {
  await page.goto(`/shelf/${copyId}`);
  for (const row of await page
    .locator(
      "#copy-edit .choice-rows label, #copy-edit .choice-buttons label, #copy-edit .switch-row",
    )
    .all()) {
    if (!(await row.isVisible())) continue;
    expect((await row.boundingBox())!.height).toBeGreaterThanOrEqual(44);
  }
});

test("folds show their value and open in place", async ({ page }) => {
  await page.goto(`/shelf/${copyId}`);
  const note = page.locator("details.fold-row", {
    hasText: "Note for borrowers",
  });
  await expect(note.locator(".fold-value")).toHaveText("None");
  await expect(page.locator("#note")).toBeHidden();
  await note.locator("summary").click();
  await expect(page.locator("#note")).toBeVisible();
});

test("loan length and passing on show only for Lend it", async ({ page }) => {
  await page.goto(`/shelf/${copyId}`);
  const passOn = page.getByRole("switch", {
    name: "Pass straight to the next reader",
  });
  await expect(passOn).toBeVisible();
  await page.getByLabel("Give it away").check();
  await expect(passOn).toBeHidden();
  await page.getByLabel("Not for now").check();
  await expect(passOn).toBeHidden();
});

test("a paused gift stays a gift", async ({ page, playwright }) => {
  const request = await playwright.request.newContext();
  await request.fetch(`${CORE}/v1/copies/${copyId}`, {
    method: "PATCH",
    headers: { "X-Member-Id": BORROWER.id, "content-type": "application/json" },
    data: { giveAway: true, lending: "paused" },
  });
  await page.goto(`/shelf/${copyId}`);
  await expect(page.getByLabel("Not for now")).toBeChecked();
  await page.locator("#copy-edit .save-bar button").click();
  await expect(page.getByText("Saved.")).toBeVisible();
  const after = await asMember(request, BORROWER.id, `/v1/copies/${copyId}`);
  expect(after.body).toMatchObject({ lending: "paused", giveAway: true });
  await request.dispose();
});
```

Also: `gifts.spec.ts:277-280` checks the `t.choiceGift` radio instead of the `giveAwayLabel` checkbox and expects it checked after saving; `book-cover.spec.ts:100-112` points the disabled-style check at `input#title` (no select is left on a book's form) and keeps its expected `dashed` / `not-allowed`.

- [ ] **Step 2: Run, expect FAIL:** from `apps/web`, `npx playwright test e2e/copy-edit.spec.ts`
- [ ] **Step 3: Implement** the page, strings and handler cleanup as above.
- [ ] **Step 4: Run, expect PASS:** `npx playwright test e2e/copy-edit.spec.ts e2e/gifts.spec.ts e2e/book-cover.spec.ts e2e/things.spec.ts e2e/assistant-hints.spec.ts e2e/a11y.spec.ts`, then `npm t -w @cdl/web`, `npm run typecheck`.
- [ ] **Step 5: Look at it:** screenshot `/shelf/<id>` on the phone and desktop projects, English and Hebrew, a book and a thing (a throwaway spec under `e2e/`, deleted after). Compare with mockup C; fix what differs.
- [ ] **Step 6: Commit:** "Editing your own book is grouped into cards, with one lending question and folded extras".

### Task 4: Ready to release

- [ ] **Step 1:** From the repo root: `npm run format`, `npm run lint`, `npm t`, `npm run typecheck`, `npm run build -w @cdl/web`. All pass.
- [ ] **Step 2:** Report to the owner: commits, the screenshots, "No expectation: behaviour unchanged", and that it is not deployed. Release (`node scripts/deploy.mjs staging web`, check, then `all web`, then `node scripts/probe.mjs`) only on their go-ahead.
