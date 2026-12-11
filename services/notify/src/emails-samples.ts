import type { Message } from "@cdl/contracts";

/** A message without its reader's language: the record adds each in turn. */
type Sample = Message extends infer M
	? M extends Message
		? Omit<M, "locale">
		: never
	: never;

const to = "noa@example.org";
const url = "https://our-street.example.org/loans/1";
const types = ["books", "things"] as const;

/**
 * Every message the library sends, with fixed words in it, down every branch
 * of its wording. emails-record.test.ts renders each in every language and
 * keeps the result: what members are sent today.
 */
export const samples: Record<string, Sample> = {
	"magic_link, with a code": {
		kind: "magic_link",
		to,
		url,
		expiresInMinutes: 15,
		code: "12345678",
	},
	"magic_link, no code": { kind: "magic_link", to, url, expiresInMinutes: 15 },
	invite_joined: { kind: "invite_joined", to, url, memberName: "Sam" },
	push_test: { kind: "push_test", to, url },
	"invitation, no type": {
		kind: "invitation",
		to,
		url,
		inviterName: "Dana",
		communityName: "Our Street Library",
		expiresInDays: 14,
	},
	"loan_decision, accepted": {
		kind: "loan_decision",
		to,
		url,
		bookTitle: "The Hobbit",
		lenderName: "Dana",
		accepted: true,
	},
	"loan_decision, declined": {
		kind: "loan_decision",
		to,
		url,
		bookTitle: "The Hobbit",
		lenderName: "Dana",
		accepted: false,
	},
	loan_message: {
		kind: "loan_message",
		to,
		url,
		bookTitle: "The Hobbit",
		fromName: "Sam",
		body: "Is Tuesday fine?\nI am <free> after 5 & before 8.",
	},
	librarian_digest: {
		kind: "librarian_digest",
		to,
		url,
		items: [
			{
				bookTitle: "The Hobbit",
				borrowerName: "Sam",
				lenderName: "Dana",
				daysOverdue: 15,
			},
			{
				bookTitle: "Emma",
				borrowerName: "Noa",
				lenderName: "Sam",
				daysOverdue: 21,
			},
		],
	},
	"handoff, agreed, place and code": {
		kind: "handoff",
		to,
		url,
		bookTitle: "The Hobbit",
		otherName: "Sam",
		stage: "agreed",
		day: "2026-12-14",
		period: "evening",
		place: "The bench by the gate",
		code: "4821",
	},
	"handoff, agreed, neither": {
		kind: "handoff",
		to,
		url,
		bookTitle: "The Hobbit",
		otherName: "Sam",
		stage: "agreed",
		day: "2026-12-14",
		period: "morning",
		place: null,
		code: null,
	},
	"report, everything": {
		kind: "report",
		to,
		url,
		reportKind: "damage",
		reporterName: "Sam",
		subjectName: "Dana",
		bookTitle: "The Hobbit",
		body: "The cover is torn.",
	},
	"report, a kind nobody named": {
		kind: "report",
		to,
		url,
		reportKind: "noise",
		reporterName: "Sam",
		subjectName: null,
		bookTitle: null,
		body: null,
	},
	"copy_damage, passed on, with words": {
		kind: "copy_damage",
		to,
		url,
		bookTitle: "The Hobbit",
		reporterName: "Sam",
		fromName: "Noa",
		body: "A page is loose.",
	},
	"copy_damage, bare": {
		kind: "copy_damage",
		to,
		url,
		bookTitle: "The Hobbit",
		reporterName: "Sam",
		fromName: null,
		body: null,
	},
	"contact, no name": {
		kind: "contact",
		to,
		topic: "data",
		fromEmail: "guest@example.org",
		fromName: null,
		body: "What do you hold about me?\n<b>Thanks</b>",
	},
	"ask, new, no date": {
		kind: "ask",
		to,
		url,
		stage: "new",
		what: "Saw",
		otherName: "Dana",
		offered: null,
		by: null,
	},
	"ask, offer, unnamed": {
		kind: "ask",
		to,
		url,
		stage: "offer",
		what: "Saw",
		otherName: "Dana",
		offered: null,
		by: null,
	},
	"ask, offer": {
		kind: "ask",
		to,
		url,
		stage: "offer",
		what: "Saw",
		otherName: "Dana",
		offered: "Hand saw",
		by: null,
	},
	"ask, taken": {
		kind: "ask",
		to,
		url,
		stage: "taken",
		what: "Saw",
		otherName: "Dana",
		offered: "Hand saw",
		by: null,
	},
	"ask, sorted": {
		kind: "ask",
		to,
		url,
		stage: "sorted",
		what: "Saw",
		otherName: "Dana",
		offered: null,
		by: null,
	},
};

for (const by of ["today", "week", "whenever"] as const)
	samples[`ask, new, ${by}`] = {
		kind: "ask",
		to,
		url,
		stage: "new",
		what: "Saw",
		otherName: "Dana",
		offered: null,
		by,
	};

for (const stage of ["answer", "handoff", "due", "overdue"] as const)
	samples[`loan_nudge, ${stage}`] = {
		kind: "loan_nudge",
		to,
		url,
		bookTitle: "The Hobbit",
		fromName: "Sam",
		stage,
		days: 3,
	};

for (const stage of ["unanswered", "due_soon", "overdue"] as const)
	samples[`loan_reminder, ${stage}`] = {
		kind: "loan_reminder",
		to,
		url,
		bookTitle: "The Hobbit",
		otherName: "Sam",
		stage,
		days: 3,
	};

for (const period of ["morning", "afternoon", "evening"] as const)
	samples[`handoff, proposed, ${period}`] = {
		kind: "handoff",
		to,
		url,
		bookTitle: "The Hobbit",
		otherName: "Sam",
		stage: "proposed",
		day: "2026-12-14",
		period,
		place: null,
		code: null,
	};

for (const reportKind of ["loss", "no_show", "conduct", "other"])
	samples[`report, ${reportKind}`] = {
		kind: "report",
		to,
		url,
		reportKind,
		reporterName: "Sam",
		subjectName: null,
		bookTitle: "The Hobbit",
		body: null,
	};

for (const event of ["reply", "resolved", "dismissed"] as const)
	for (const toModerators of [true, false])
		for (const full of [true, false])
			samples[
				`report_update, ${event}, ${toModerators ? "to moderators" : "to the reporter"}, ${full ? "full" : "bare"}`
			] = {
				kind: "report_update",
				to,
				url,
				bookTitle: full ? "The Hobbit" : null,
				event,
				toModerators,
				body: full ? "We spoke to both of you." : null,
			};

for (const topic of ["feedback", "data", "complaint"] as const)
	samples[`contact, ${topic}`] = {
		kind: "contact",
		to,
		topic,
		fromEmail: "guest@example.org",
		fromName: "Guest",
		body: "A few words.",
	};

for (const libraryType of types) {
	const title = libraryType === "things" ? "Ladder" : "The Hobbit";
	samples[`invitation, ${libraryType}`] = {
		kind: "invitation",
		libraryType,
		to,
		url,
		inviterName: "Dana",
		communityName: "Our Street Library",
		expiresInDays: 14,
	};
	for (const relay of [false, true])
		for (const note of [null, "For the weekend, please."])
			samples[
				`loan_request, ${libraryType}${relay ? ", relay" : ""}${note ? ", note" : ""}`
			] = {
				kind: "loan_request",
				libraryType,
				to,
				url,
				bookTitle: title,
				borrowerName: "Sam",
				note,
				relay,
			};
	samples[`waitlist_offer, ${libraryType}`] = {
		kind: "waitlist_offer",
		libraryType,
		to,
		url,
		bookTitle: title,
		ownerName: "Dana",
		hours: 48,
	};
	samples[`wishlist_available, ${libraryType}`] = {
		kind: "wishlist_available",
		libraryType,
		to,
		url,
		bookTitle: title,
		ownerName: "Dana",
	};
	for (const stage of ["proposed", "agreed", "declined", "queued"] as const)
		for (const by of ["borrower", "lender"] as const)
			for (const waiting of [false, true])
				samples[
					`loan_give, ${libraryType}, ${stage}, by the ${by}${waiting ? ", others wait" : ""}`
				] = {
					kind: "loan_give",
					libraryType,
					to,
					url,
					bookTitle: title,
					otherName: "Sam",
					stage,
					by,
					note: "It suits you better.",
					waiting,
				};
	samples[`loan_give, ${libraryType}, proposed, no note`] = {
		kind: "loan_give",
		libraryType,
		to,
		url,
		bookTitle: title,
		otherName: "Sam",
		stage: "proposed",
		by: "borrower",
	};
	for (const stage of ["soon", "back"] as const)
		for (const waiting of [false, true])
			samples[
				`shelf_return, ${libraryType}, ${stage}${waiting ? ", others wait" : ""}`
			] = {
				kind: "shelf_return",
				libraryType,
				to,
				url,
				bookTitle: title,
				at: 1798761600,
				stage,
				waiting,
			};
}
