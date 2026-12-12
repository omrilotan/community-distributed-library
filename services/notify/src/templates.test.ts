import { describe, expect, it } from "vitest";
import { render } from "./templates.ts";

const all = (rendered: { subject: string; text: string }) =>
	`${rendered.subject}\n${rendered.text}`;

describe("messages in a library of things", () => {
	for (const locale of ["en", "he"] as const) {
		it(`do not call a thing a book (${locale})`, () => {
			const invitation = render({
				kind: "invitation",
				libraryType: "things",
				to: "noa@example.com",
				locale,
				url: "https://library.example.org/auth/callback?token=x",
				inviterName: "Dana",
				communityName: "Staging",
				expiresInDays: 14,
			});
			const offer = render({
				kind: "waitlist_offer",
				libraryType: "things",
				to: "noa@example.com",
				locale,
				url: "https://library.example.org/works/x",
				bookTitle: "Ladder",
				ownerName: "Sam",
				hours: 48,
			});
			for (const text of [all(invitation), all(offer)])
				expect(text).not.toMatch(/\bbook|ספר(?!ייה|יית)/i);
		});
	}

	for (const locale of ["en", "he"] as const) {
		it(`say each stage of an ask, naming what was asked for (${locale})`, () => {
			const ask = (stage: "new" | "offer" | "taken" | "sorted") =>
				all(
					render({
						kind: "ask",
						to: "noa@example.com",
						locale,
						url: "https://library.example.org/loans",
						stage,
						what: "Saw",
						otherName: "Dana",
						offered: stage === "offer" || stage === "taken" ? "Hand saw" : null,
						by: stage === "new" ? "today" : null,
					}),
				);
			for (const stage of ["new", "offer", "taken", "sorted"] as const) {
				const text = ask(stage);
				expect(text).toContain("Dana");
				expect(text).toContain("https://library.example.org/loans");
				expect(text).not.toMatch(/\bbook|ספר(?!ייה|יית)|undefined|null/i);
			}
			expect(ask("new")).toContain("Saw");
			expect(ask("offer")).toContain("Hand saw");
			expect(ask("taken")).toContain("Hand saw");
			expect(ask("sorted")).toContain("Saw");
		});
	}

	it("still speak of books in a books library", () => {
		const invitation = render({
			kind: "invitation",
			to: "noa@example.com",
			locale: "en",
			url: "https://our-street.example.org/auth/callback?token=x",
			inviterName: "Dana",
			communityName: "Our Street",
			expiresInDays: 14,
		});
		expect(all(invitation)).toContain("lend each other books");
	});
});

describe("a subject", () => {
	it("is one line, whatever a name carries", () => {
		const request = render({
			kind: "loan_request",
			to: "dana@example.com",
			locale: "en",
			url: "https://library.example.org/loans/x",
			borrowerName: "Sam\r\nBcc: everyone@example.com",
			bookTitle: "Two\nlines",
			note: null,
			relay: false,
		});
		expect(request.subject).not.toMatch(/[\r\n]/);
		expect(request.subject).toContain("Sam Bcc: everyone@example.com");
	});
});

describe("a sign-in email", () => {
	const ask = (code?: string) =>
		render({
			kind: "magic_link",
			to: "sam@example.com",
			locale: "he",
			url: "https://library.example.org/auth/callback?token=t",
			expiresInMinutes: 15,
			...(code ? { code } : {}),
		});

	it("shows the code under the link, split in two, left to right", () => {
		const sent = ask("12345678");
		expect(sent.text).toContain("1234 5678");
		expect(sent.html).toContain('dir="ltr"');
		expect(sent.html).toContain("1234 5678");
	});

	it("says nothing of a code when none was made", () => {
		const sent = ask();
		expect(sent.text).not.toMatch(/\d{4} \d{4}/);
		expect(sent.html).not.toContain('dir="ltr" style');
	});
});

describe("gifts", () => {
	const base = {
		to: "sam@example.com",
		url: "https://library.example.org/loans/x",
		bookTitle: "Dune",
		otherName: "Dana",
	};
	for (const locale of ["en", "he"] as const) {
		for (const libraryType of ["books", "things"] as const) {
			it(`renders every stage with the title and link (${locale}, ${libraryType})`, () => {
				const title = libraryType === "things" ? "Ladder" : "Dune";
				const texts = [
					...(["proposed", "agreed", "declined", "queued"] as const).flatMap(
						(stage) =>
							(["borrower", "lender"] as const).map((by) =>
								render({
									...base,
									bookTitle: title,
									kind: "loan_give",
									libraryType,
									locale,
									stage,
									by,
									note: "please",
								}),
							),
					),
					...(["soon", "back"] as const).map((stage) =>
						render({
							...base,
							bookTitle: title,
							kind: "shelf_return",
							libraryType,
							locale,
							stage,
							at: 1_800_000_000,
						}),
					),
				];
				for (const rendered of texts) {
					expect(all(rendered)).toContain(title);
					expect(rendered.text).toContain(base.url);
					if (libraryType === "things")
						expect(all(rendered)).not.toMatch(/\bbook|ספר(?!ייה|יית)/i);
				}
			});
		}
	}

	it("tells a moved requester they wait, not that they were refused", () => {
		const rendered = render({
			...base,
			kind: "loan_give",
			locale: "en",
			stage: "queued",
			by: "lender",
		});
		expect(all(rendered)).toMatch(/waiting list/i);
	});

	for (const locale of ["en", "he"] as const) {
		it(`names no one in the queued notice, and quotes the note only when proposed (${locale})`, () => {
			const queued = render({
				...base,
				kind: "loan_give",
				locale,
				stage: "queued",
				by: "lender",
				otherName: "Sam",
				note: "secret",
			});
			expect(all(queued)).not.toContain("Sam");
			for (const stage of ["agreed", "declined", "queued"] as const)
				expect(
					all(
						render({
							...base,
							kind: "loan_give",
							locale,
							stage,
							by: "borrower",
							note: "secret",
						}),
					),
				).not.toContain("secret");
			expect(
				all(
					render({
						...base,
						kind: "loan_give",
						locale,
						stage: "proposed",
						by: "borrower",
						note: "secret",
					}),
				),
			).toContain("secret");
		});

		it(`says others wait and offers no keeping, but always the later date (${locale})`, () => {
			const keep =
				locale === "en" ? /keep it to yourself/ : /לשמור אותו לעצמכם/;
			const later = locale === "en" ? /push the date back/ : /לדחות את המועד/;
			for (const waiting of [true, false]) {
				const agreed = render({
					...base,
					kind: "loan_give",
					locale,
					stage: "agreed",
					by: "borrower",
					waiting,
				});
				const soon = render({
					...base,
					kind: "shelf_return",
					locale,
					stage: "soon",
					at: 1_800_000_000,
					waiting,
				});
				for (const rendered of [agreed, soon]) {
					expect(rendered.text).toMatch(later);
					expect(keep.test(rendered.text)).toBe(!waiting);
				}
			}
		});
	}

	it("uses the noun for the kind of library in Hebrew", () => {
		const text = (libraryType: "books" | "things") =>
			render({
				...base,
				kind: "shelf_return",
				libraryType,
				locale: "he",
				stage: "back",
				at: 1,
			}).text;
		expect(text("books")).toContain("הספר");
		expect(text("things")).toContain("הפריט");
	});

	it("drops the article after the Hebrew prefix", () => {
		const text = (libraryType: "books" | "things") =>
			render({
				...base,
				kind: "shelf_return",
				libraryType,
				locale: "he",
				stage: "soon",
				at: 1_800_000_000,
				waiting: true,
			}).text;
		expect(text("books")).toContain("מחכים לספר");
		expect(text("things")).toContain("מחכים לפריט");
		for (const kind of ["books", "things"] as const)
			expect(text(kind)).not.toMatch(/ל(הספר|הפריט)/);
	});
});

describe("a neighbour joined from your invite", () => {
	const joined = (locale: "en" | "he", memberName = "Rina") =>
		render({
			kind: "invite_joined",
			to: "sam@example.com",
			locale,
			url: "https://library.example.org/settings#invite",
			memberName,
		});

	for (const locale of ["en", "he"] as const) {
		it(`names them, in the subject and the first line, with the link (${locale})`, () => {
			const rendered = joined(locale);
			expect(rendered.subject).toContain("Rina");
			// What a phone shows under the title: the first line.
			const first = rendered.text.split("\n").find((line) => line.trim())!;
			expect(first).toContain("Rina");
			expect(first).not.toBe(rendered.subject);
			expect(rendered.text).toContain(
				"https://library.example.org/settings#invite",
			);
		});
	}

	it("is in the reader's language", () => {
		expect(joined("en").subject).toBe("Rina joined from your invite");
		expect(joined("he").subject).toBe("Rina הצטרפו לספרייה בזכותכם");
		expect(joined("he").subject).not.toMatch(/joined|invite/);
	});

	it("keeps the subject to one line, whatever a name carries", () => {
		const rendered = joined("en", "Rina\r\nBcc: everyone@example.com");
		expect(rendered.subject).not.toMatch(/[\r\n]/);
	});
});

describe("a time for a handoff", () => {
	const agreed = {
		kind: "handoff",
		to: "sam@example.com",
		url: "https://our-street.example.org/loans/1",
		bookTitle: "The Hobbit",
		otherName: "Dana",
		stage: "agreed",
		day: "2026-12-14",
		period: "morning",
		place: null,
		code: null,
	} as const;

	it("names the day, not its digits", () => {
		const { subject, text } = render({ ...agreed, locale: "en" });
		expect(subject).toContain("Monday, December 14 in the morning");
		expect(text).toContain("Monday, December 14 in the morning");
		expect(subject + text).not.toMatch(/\d{4}-\d{2}-\d{2}/);
	});

	it("names it in the reader's language", () => {
		const { subject } = render({ ...agreed, locale: "he" });
		expect(subject).toContain("יום שני, 14 בדצמבר");
		expect(subject).not.toMatch(/\d{4}-\d{2}-\d{2}/);
	});

	it("is still sent when the day is no date", () => {
		const { subject } = render({ ...agreed, day: "2026-13-45", locale: "en" });
		expect(subject).toContain("2026-13-45 in the morning");
	});

	it("names the day a time is proposed for, too", () => {
		const { text } = render({ ...agreed, stage: "proposed", locale: "en" });
		expect(text).toContain("Monday, December 14 in the morning");
	});
});
