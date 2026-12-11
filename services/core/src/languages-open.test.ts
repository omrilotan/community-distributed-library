import { env } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import { LibrarySettings, Locale, readLibraryTexts } from "@cdl/contracts";
import { codes } from "@cdl/languages/codes";
import { activeLoan, api, as, COPY_B, DANA, heard, SAM } from "../test/api.ts";

const FINCH = "01J0COMMUNITY0000000FINCH";

const stored = () =>
	env.DB.prepare(
		"SELECT languages, default_locale, languages_offered, language_default FROM communities WHERE id = ?",
	)
		.bind(FINCH)
		.first<{
			languages: string;
			default_locale: string;
			languages_offered: string;
			language_default: string;
		}>();

const admin = () =>
	env.DB.prepare(
		"UPDATE memberships SET role = 'admin' WHERE member_id = ? AND community_id = ?",
	)
		.bind(DANA, FINCH)
		.run();

const sent = async () =>
	(
		env.NOTIFY as unknown as {
			sentMessages(): Promise<{ kind: string; to: string; locale: string }[]>;
		}
	).sentMessages();

afterEach(async () => {
	await env.DB.batch([
		env.DB.prepare(
			"UPDATE memberships SET role = 'moderator' WHERE member_id = ? AND community_id = ?",
		).bind(DANA, FINCH),
		env.DB.prepare(
			"UPDATE communities SET languages_offered = 'en,he', language_default = 'en', texts = '{}' WHERE id = ?",
		).bind(FINCH),
		env.DB.prepare("UPDATE members SET locale = 'en'"),
	]);
});

describe("a language code", () => {
	it("is any language this code base builds, and no other", () => {
		for (const code of codes) expect(Locale.safeParse(code).success).toBe(true);
		expect(Locale.safeParse("xx").success).toBe(false);
	});

	it("is what a library may offer: one or more, each once", () => {
		const settings = {
			name: "Our Street",
			loanDays: 21,
			memberInvitesOpen: 5,
			memberInviteDays: 14,
		};
		const ok = (languages: unknown) =>
			LibrarySettings.safeParse({ ...settings, languages }).success;
		expect(ok(["en"])).toBe(true);
		expect(ok([...codes])).toBe(true);
		expect(ok([])).toBe(false);
		expect(ok(["en", "en"])).toBe(false);
		expect(ok(["en", "xx"])).toBe(false);
	});
});

describe("a library's words in a language no longer built", () => {
	it("are left out, and the other languages' words are still read", () => {
		expect(
			readLibraryTexts({ en: { name: "Our Street" }, xx: { name: "Xx" } }),
		).toEqual({ en: { name: "Our Street" } });
		// One language's words that do not fit cost only that language.
		expect(
			readLibraryTexts({ en: { name: "Our Street" }, he: { name: "" } }),
		).toEqual({ en: { name: "Our Street" } });
		expect(readLibraryTexts("nonsense")).toEqual({});
		expect(readLibraryTexts(null)).toEqual({});
	});

	it("do not hide the rest from visitors", async () => {
		await env.DB.prepare("UPDATE communities SET texts = ? WHERE id = ?")
			.bind(
				JSON.stringify({ en: { tagline: "Lend a book" }, xx: { name: "Xx" } }),
				FINCH,
			)
			.run();
		expect((await api(null, "GET", "/v1/community")).body.texts).toEqual({
			en: { tagline: "Lend a book" },
		});
	});
});

describe("a library that stored a language no longer built", () => {
	it("offers what is left, opens in it, and its settings still save", async () => {
		await admin();
		await env.DB.prepare(
			"UPDATE communities SET languages_offered = 'en,xx', language_default = 'xx' WHERE id = ?",
		)
			.bind(FINCH)
			.run();
		const said = (await api(null, "GET", "/v1/community")).body;
		expect(said.languages).toEqual(["en"]);
		expect(said.defaultLocale).toBe("en");

		const { texts: _, ...settings } = (await as(DANA).get("/v1/admin/settings"))
			.body;
		expect(settings.languages).toEqual(["en"]);
		expect(settings.defaultLocale).toBe("en");
		expect(
			(
				await as(DANA).patch("/v1/admin/settings", {
					...settings,
					loanDays: 14,
				})
			).status,
		).toBe(204);
	});

	it("with none left, offers English", async () => {
		await env.DB.prepare(
			"UPDATE communities SET languages_offered = 'xx', language_default = 'xx' WHERE id = ?",
		)
			.bind(FINCH)
			.run();
		const said = (await api(null, "GET", "/v1/community")).body;
		expect(said.languages).toEqual(["en"]);
		expect(said.defaultLocale).toBe("en");
	});
});

describe("where a library's languages are kept", () => {
	it("is the new columns; the old ones stay as the release before left them", async () => {
		await admin();
		const before = await stored();
		const { texts: _, ...settings } = (await as(DANA).get("/v1/admin/settings"))
			.body;
		expect(
			(
				await as(DANA).patch("/v1/admin/settings", {
					...settings,
					languages: ["he"],
					defaultLocale: "he",
				})
			).status,
		).toBe(204);
		expect(await stored()).toEqual({
			languages: before?.languages,
			default_locale: before?.default_locale,
			languages_offered: "he",
			language_default: "he",
		});
	});
});

const pushed = async () =>
	(
		env.NOTIFY as unknown as {
			pushedMessages(): Promise<{ kind: string; locale: string }[]>;
		}
	).pushedMessages();

const subscribe = (member: string, name: string) =>
	env.DB.prepare(
		`INSERT INTO push_subscriptions (id, member_id, endpoint, p256dh, auth, created_at)
		 VALUES (?, ?, ?, 'k', 'a', 1)`,
	)
		.bind(`sub-${name}`, member, `https://push.example/${name}`)
		.run();

describe("a notification on someone's phone", () => {
	afterEach(() => env.DB.prepare("DELETE FROM push_subscriptions").run());

	it("is in the library's language when theirs is no longer offered", async () => {
		await env.DB.batch([
			env.DB.prepare(
				"UPDATE communities SET languages_offered = 'en', language_default = 'en' WHERE id = ?",
			).bind(FINCH),
			env.DB.prepare("UPDATE members SET locale = 'he'"),
		]);
		await subscribe(DANA, "dana");
		await subscribe(SAM, "sam");
		const already = (await pushed()).length;
		await activeLoan(SAM, DANA, COPY_B);
		await heard();
		const since = (await pushed()).slice(already);
		expect(since.length).toBeGreaterThan(0);
		expect(since.map((message) => message.locale)).toEqual(
			since.map(() => "en"),
		);
	});

	it("still arrives when their stored language is no longer built", async () => {
		await env.DB.prepare("UPDATE members SET locale = 'xx'").run();
		await subscribe(SAM, "sam-test");
		const already = (await pushed()).length;
		const tried = await as(SAM).post("/v1/me/push/test", {
			endpoint: "https://push.example/sam-test",
		});
		expect(tried.status).toBe(200);
		expect((await pushed()).slice(already).map((m) => m.locale)).toEqual([
			"en",
		]);
	});
});

describe("the library's words in a language no longer built", () => {
	it("are kept through a save, for the day the language is back", async () => {
		await admin();
		await env.DB.prepare("UPDATE communities SET texts = ? WHERE id = ?")
			.bind(
				JSON.stringify({ en: { tagline: "Lend a book" }, xx: { name: "Xx" } }),
				FINCH,
			)
			.run();
		const { texts: _, ...settings } = (await as(DANA).get("/v1/admin/settings"))
			.body;
		expect(
			(
				await as(DANA).patch("/v1/admin/settings", {
					...settings,
					texts: { en: { tagline: "Lend a tool" } },
				})
			).status,
		).toBe(204);
		const row = await env.DB.prepare(
			"SELECT texts FROM communities WHERE id = ?",
		)
			.bind(FINCH)
			.first<{ texts: string }>();
		expect(JSON.parse(row!.texts)).toEqual({
			en: { tagline: "Lend a tool" },
			xx: { name: "Xx" },
		});
	});
});

describe("the language to write in, when the library cannot be read", () => {
	it("is the one stored, so an email is still sent", async () => {
		const { spoken } = await import("./library.ts");
		await env.DB.prepare(
			`INSERT INTO communities (id, slug, name, centre_lat, centre_lng, radius_m, join_policy, loan_days, created_at)
			 VALUES ('01J0COMMUNITY000000SECOND', 'second', 'Second', 0, 0, 1000, 'invite', 21, 1)`,
		).run();
		try {
			expect(await spoken(env, "he")).toBe("he");
			expect(await spoken(env, "xx")).toBe("en");
			expect(await spoken(env, null)).toBe("en");
		} finally {
			await env.DB.prepare(
				"DELETE FROM communities WHERE id = '01J0COMMUNITY000000SECOND'",
			).run();
		}
	});
});

describe("someone whose language the library no longer offers", () => {
	it("gets a sign-in email in the library's own", async () => {
		await env.DB.prepare(
			"UPDATE communities SET languages_offered = 'en', language_default = 'en' WHERE id = ?",
		)
			.bind(FINCH)
			.run();
		const asked = await api(null, "POST", "/v1/auth/magic-link", {
			email: "sam@example.com",
			locale: "he",
		});
		expect(asked.status).toBe(200);
		const [last] = (await sent())
			.filter((message) => message.kind === "magic_link")
			.slice(-1);
		expect(last?.locale).toBe("en");
	});

	it("gets every other email in the library's own too", async () => {
		await env.DB.batch([
			env.DB.prepare(
				"UPDATE communities SET languages_offered = 'en', language_default = 'en' WHERE id = ?",
			).bind(FINCH),
			env.DB.prepare("UPDATE members SET locale = 'he'"),
		]);
		const already = (await sent()).length;
		await activeLoan(SAM, DANA, COPY_B);
		await heard();
		const since = (await sent()).slice(already);
		expect(since.length).toBeGreaterThan(0);
		expect(since.map((message) => message.locale)).toEqual(
			since.map(() => "en"),
		);
	});
});
