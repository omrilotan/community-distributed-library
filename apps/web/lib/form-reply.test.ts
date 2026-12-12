import { describe, expect, it } from "vitest";
import {
	BACKGROUND_HEADER,
	formReply,
	seeOther,
	settled,
} from "./form-reply.ts";

describe("seeOther", () => {
	it("sends the browser to read a page, with GET", () => {
		const response = seeOther("/loans?closed=1");
		expect(response.status).toBe(303);
		expect(response.headers.get("location")).toBe("/loans?closed=1");
	});

	it("carries a cookie along", () => {
		const response = seeOther("/login", {
			"set-cookie": "session=; Max-Age=0",
		});
		expect(response.headers.get("location")).toBe("/login");
		expect(response.headers.get("set-cookie")).toBe("session=; Max-Age=0");
	});

	it("never lets the headers it is given change where it goes", () => {
		const response = seeOther("/shelf", { location: "https://example.org/" });
		expect(response.headers.get("location")).toBe("/shelf");
	});
});

describe("settled", () => {
	const where = (status: number) =>
		settled(status, 204, "/shelf?saved=1", "/shelf?error=1").headers.get(
			"location",
		);

	it("goes to the done page when core answered as expected", () => {
		expect(where(204)).toBe("/shelf?saved=1");
	});

	it("asks to sign in again when the session is gone", () => {
		expect(where(401)).toBe("/login");
	});

	it("goes to the failed page for anything else, another success too", () => {
		expect(where(200)).toBe("/shelf?error=1");
		expect(where(403)).toBe("/shelf?error=1");
		expect(where(500)).toBe("/shelf?error=1");
	});
});

describe("formReply", () => {
	it("redirects a plain submit", () => {
		const response = formReply(
			new Request("https://example.org/api/x", { method: "POST" }),
			"/loans",
			true,
		);
		expect(response.status).toBe(303);
		expect(response.headers.get("location")).toBe("/loans");
	});

	it("answers a background submit with the outcome, never stored", async () => {
		const response = formReply(
			new Request("https://example.org/api/x", {
				method: "POST",
				headers: { [BACKGROUND_HEADER]: "background" },
			}),
			"/loans?error=1",
			false,
		);
		expect(response.status).toBe(400);
		expect(response.headers.get("cache-control")).toBe("no-store");
		expect(await response.json()).toEqual({
			ok: false,
			location: "/loans?error=1",
		});
	});
});
