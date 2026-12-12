import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, test } from "node:test";
import { root } from "../libraries.mjs";

/**
 * The diagrams in the docs are Mermaid, drawn by GitHub. Nothing here draws
 * them, so a diagram that does not parse is a red box on the page that no
 * test sees. This holds the one mistake that has broken a diagram so far;
 * it is no parser. After changing a diagram, look at it on GitHub.
 */
const files = execFileSync("git", ["ls-files", "*.md"], {
	cwd: root,
	encoding: "utf8",
})
	.split("\n")
	.filter(Boolean);

const diagrams = files.flatMap((file) =>
	[
		...readFileSync(join(root, file), "utf8").matchAll(
			/```mermaid\n([\s\S]*?)```/g,
		),
	].map((match, index) => ({
		name: `${file} #${index + 1}`,
		lines: match[1].split("\n"),
	})),
);

describe("the diagrams in the docs", () => {
	test("are found", () => assert.ok(diagrams.length >= 9));

	test("have no semicolon in a sequence diagram: it ends the line there", () => {
		assert.deepEqual(
			diagrams
				.filter(({ lines }) => lines[0].trim() === "sequenceDiagram")
				.flatMap(({ name, lines }) =>
					lines.filter((line) => line.includes(";")).map(() => name),
				),
			[],
		);
	});
});
