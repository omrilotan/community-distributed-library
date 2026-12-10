import { env } from "cloudflare:test";
import { afterEach, describe, expect, it } from "vitest";
import { backup } from "./backup.ts";

const at = new Date("2026-12-10T14:05:09.123Z");

describe("backup", () => {
	afterEach(async () => {
		const listed = await env.BACKUPS!.list({ prefix: "d1/" });
		if (listed.objects.length)
			await env.BACKUPS!.delete(listed.objects.map((object) => object.key));
	});

	it("names the nightly snapshot by its day", async () => {
		const result = await backup(env, at);
		expect(result?.key).toBe("d1/2026-12-10.sql");
	});

	it("never replaces the nightly snapshot with one taken on demand", async () => {
		await env.BACKUPS!.put("d1/2026-12-10.sql", "-- the good copy");
		const result = await backup(env, at, { onDemand: true });
		expect(result?.key).toBe("d1/2026-12-10T14-05-09-123Z.sql");
		const nightly = await env.BACKUPS!.get("d1/2026-12-10.sql");
		expect(await nightly!.text()).toBe("-- the good copy");
		expect(await env.BACKUPS!.head(result!.key)).not.toBeNull();
	});

	it("keeps an on-demand snapshot apart even before tonight's runs", async () => {
		const early = await backup(env, at, { onDemand: true });
		const nightly = await backup(env, new Date("2026-12-10T03:20:00Z"));
		expect(early?.key).not.toBe(nightly?.key);
		expect(await env.BACKUPS!.head(early!.key)).not.toBeNull();
	});

	it("removes snapshots older than 30 days, nightly or on demand, and keeps the rest", async () => {
		await env.BACKUPS!.put("d1/2026-11-01.sql", "-- old");
		await env.BACKUPS!.put(
			"d1/2026-11-01T10-00-00-000Z.sql",
			"-- old, on demand",
		);
		await env.BACKUPS!.put("d1/2026-11-20.sql", "-- recent");
		await backup(env, at);
		const listed = await env.BACKUPS!.list({ prefix: "d1/" });
		expect(listed.objects.map((object) => object.key).sort()).toEqual([
			"d1/2026-11-20.sql",
			"d1/2026-12-10.sql",
		]);
	});
});
