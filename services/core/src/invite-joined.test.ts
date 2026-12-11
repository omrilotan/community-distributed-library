import { env } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import { api, as, DANA, SAM } from "../test/api.ts";
import { CHECKS } from "./checks.ts";

type Sent = {
	kind: string;
	to: string;
	url: string;
	locale: string;
	memberName?: string;
};

const sent = async () =>
	(env.NOTIFY as unknown as { sentMessages(): Promise<Sent[]> }).sentMessages();

/** Whoever was told that a neighbour joined, since `from`. */
const told = async (to: string, from = 0) =>
	(await sent())
		.slice(from)
		.filter((message) => message.kind === "invite_joined" && message.to === to);

/** A neighbour follows an invite's link: asks for a sign-in link, then opens it. */
async function join(invite: string, email: string) {
	const asked = await api(null, "POST", "/v1/auth/magic-link", {
		email,
		invite,
	});
	expect(asked.status).toBe(200);
	const link = (await sent())
		.filter((message) => message.kind === "magic_link" && message.to === email)
		.at(-1)!;
	return api(null, "POST", "/v1/auth/exchange", {
		token: new URL(link.url).searchParams.get("token")!,
	});
}

const untold = CHECKS.find((check) => check.name === "invite_join_untold")!;
const at = () => Math.floor(Date.now() / 1000);

// Each test's neighbour has their own address. Afterwards they are made to
// have joined long ago, so no later test's check counts them.
afterEach(async () => {
	await env.DB.batch([
		env.DB.prepare("DELETE FROM notices WHERE kind = 'invite_joined'"),
		env.DB.prepare(
			"UPDATE members SET created_at = 1 WHERE invited_via IS NOT NULL",
		),
	]);
});

describe("someone whose invite a neighbour used", () => {
	it("hears of it, by the neighbour's name, with a way to their invites", async () => {
		const invite = await as(SAM).post("/v1/invites", {});
		expect(invite.status).toBe(201);
		const before = (await sent()).length;

		const joined = await join(invite.body.token, "rina.first@example.com");
		expect(joined.body.isNew).toBe(true);

		const [message, ...more] = await told("sam@example.com", before);
		expect(more).toEqual([]);
		// In the inviter's own language, not the newcomer's.
		const own = await env.DB.prepare("SELECT locale FROM members WHERE id = ?")
			.bind(SAM)
			.first<{ locale: string }>();
		expect(message).toMatchObject({
			memberName: "rina.first",
			locale: own!.locale,
		});
		expect(new URL(message!.url).pathname).toBe("/settings");
		expect(new URL(message!.url).hash).toBe("#invite");
	});

	it("finds it in their news, with no name kept", async () => {
		const invite = await as(SAM).post("/v1/invites", {});
		await join(invite.body.token, "rina.news@example.com");
		const kept = await env.DB.prepare(
			"SELECT detail, title, url FROM notices WHERE member_id = ? AND kind = 'invite_joined'",
		)
			.bind(SAM)
			.all<{ detail: string | null; title: string | null; url: string }>();
		expect(kept.results).toHaveLength(1);
		expect(kept.results[0]).toMatchObject({ detail: null, title: null });
		expect(JSON.stringify(kept.results)).not.toContain("rina");
	});

	it("hears nothing more when the same neighbour signs in again", async () => {
		const invite = await as(SAM).post("/v1/invites", {});
		await join(invite.body.token, "rina.again@example.com");
		const before = (await sent()).length;
		const again = await api(null, "POST", "/v1/auth/magic-link", {
			email: "rina.again@example.com",
		});
		expect(again.status).toBe(200);
		const link = (await sent())
			.filter((message) => message.kind === "magic_link")
			.at(-1)!;
		await api(null, "POST", "/v1/auth/exchange", {
			token: new URL(link.url).searchParams.get("token")!,
		});
		expect(await told("sam@example.com", before)).toEqual([]);
	});
});

describe("a link made for many", () => {
	it("does not write to its maker at each join", async () => {
		const invite = await as(DANA).post("/v1/invites", { maxUses: 5 });
		expect(invite.status).toBe(201);
		const before = (await sent()).length;
		const joined = await join(invite.body.token, "street.party@example.com");
		expect(joined.body.isNew).toBe(true);
		expect(await told("dana@example.com", before)).toEqual([]);
	});
});

describe("the check invite_join_untold", () => {
	const backdate = (email: string) =>
		env.DB.prepare("UPDATE members SET created_at = ? WHERE email = ?")
			.bind(at() - 3600, email)
			.run();

	it("is 0 when the inviter was told, and for a link made for many", async () => {
		expect(untold.severity).toBe("warn");
		const one = await as(SAM).post("/v1/invites", {});
		await join(one.body.token, "rina.told@example.com");
		const many = await as(DANA).post("/v1/invites", { maxUses: 5 });
		await join(many.body.token, "street.fair@example.com");
		await env.DB.batch([
			env.DB.prepare(
				"UPDATE notices SET created_at = ? WHERE kind = 'invite_joined'",
			).bind(at() - 3600),
		]);
		await backdate("rina.told@example.com");
		await backdate("street.fair@example.com");
		expect(await untold.count(env, at())).toBe(0);
	});

	it("counts a neighbour who joined an hour ago with nothing told", async () => {
		const one = await as(SAM).post("/v1/invites", {});
		await join(one.body.token, "rina.untold@example.com");
		await env.DB.prepare(
			"DELETE FROM notices WHERE kind = 'invite_joined'",
		).run();
		// Too soon to say: the telling may still be on its way.
		expect(await untold.count(env, at())).toBe(0);
		await backdate("rina.untold@example.com");
		expect(await untold.count(env, at())).toBe(1);
	});

	it("looks at the last day only", async () => {
		const one = await as(SAM).post("/v1/invites", {});
		await join(one.body.token, "rina.longago@example.com");
		await env.DB.batch([
			env.DB.prepare("DELETE FROM notices WHERE kind = 'invite_joined'"),
			env.DB.prepare(
				"UPDATE members SET created_at = ? WHERE email = 'rina.longago@example.com'",
			).bind(at() - 2 * 24 * 3600),
		]);
		expect(await untold.count(env, at())).toBe(0);
	});
});
