import { describe, expect, it } from "vitest";
import { agentHint, hintText } from "./agent-hint.ts";

describe("the line for AI assistants", () => {
	it("gives the calls a script makes, and describes rather than orders", () => {
		expect(hintText("books")).toMatch(/^For AI assistants: /);
		expect(
			agentHint("books").flatMap((part) =>
				typeof part === "string" ? [] : [part.code],
			),
		).toEqual([
			"await document.modelContext.getTools()",
			"await window.cdlTools.run(name, input)",
		]);
		expect(hintText("books")).not.toMatch(
			/\b(you must|always|never|ignore|do not)\b/i,
		);
	});
});
