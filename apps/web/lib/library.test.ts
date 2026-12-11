import { beforeEach, describe, expect, it, vi } from "vitest";

const coreRaw = vi.fn();
vi.mock("./core.ts", () => ({ coreRaw }));

const { answered, library } = await import("./library.ts");

describe("whether core answered for the library", () => {
	beforeEach(() => coreRaw.mockReset());

	it("is false when core does not answer, so nothing is said in its name", async () => {
		coreRaw.mockResolvedValueOnce(new Response("down", { status: 503 }));
		expect(answered(await library())).toBe(false);
		coreRaw.mockRejectedValueOnce(new Error("Network connection lost."));
		expect(answered(await library())).toBe(false);
	});

	it("is true when it does", async () => {
		coreRaw.mockResolvedValueOnce(
			Response.json({ name: "Our Street Shed", type: "things" }),
		);
		const info = await library();
		expect(answered(info)).toBe(true);
		expect(info.type).toBe("things");
	});
});
