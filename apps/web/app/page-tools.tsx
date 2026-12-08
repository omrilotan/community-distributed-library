"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";

interface Described {
	name: string;
	description: string;
	inputSchema: object;
	annotations: { readOnlyHint: boolean };
}

interface ModelContext {
	registerTool(
		tool: Described & {
			execute(input: unknown, use?: { signal?: AbortSignal }): Promise<string>;
		},
		options?: { signal?: AbortSignal },
	): unknown;
}

/** What `window.cdlTools` offers a script running in the page. */
export interface CdlTools {
	/** Every tool, as plain data: name, description, inputSchema, annotations. */
	list(): Promise<Described[]>;
	/** Runs one as the signed-in member; the answer, or "Error <status>: …", as text. */
	run(name: string, input?: unknown): Promise<string>;
}

/**
 * Offers an agent in the browser what the library's MCP server offers an
 * assistant: the same tools, through WebMCP, where the browser has it
 * (`document.modelContext`, earlier `navigator.modelContext`).
 *
 * The same tools are also on `window.cdlTools`, in every browser, for an
 * agent that runs scripts in the page: the WebMCP API is still moving
 * (`navigator` to `document`; `executeTool` only in newer Chrome), and the
 * objects `getTools()` returns hold the window, so a script cannot hand
 * them back. `cdlTools.list()` gives plain data, `cdlTools.run(name, input)`
 * runs one. The list is fetched only when something asks for it.
 *
 * The list comes from /api/tools, for this member; each call goes back
 * there and runs as them. After a call that changed something the page is
 * drawn again, so what the agent did is what the member sees.
 */
export function PageTools() {
	const router = useRouter();
	useEffect(() => {
		const controller = new AbortController();
		const { signal } = controller;

		let listed: Promise<Described[]> | null = null;
		const list = () =>
			(listed ??= fetch("/api/tools", { signal }).then(async (response) => {
				if (!response.ok) {
					listed = null; // signed out meanwhile: ask again next time
					return [];
				}
				return (await response.json()) as Described[];
			}));

		const call = async (
			tool: Described,
			input: unknown,
			use?: { signal?: AbortSignal },
		) => {
			// Before Chrome 155 the input could come as JSON text.
			const body =
				typeof input === "string" ? input : JSON.stringify(input ?? {});
			const reply = await fetch(`/api/tools/${encodeURIComponent(tool.name)}`, {
				method: "POST",
				headers: { "content-type": "application/json" },
				body,
				...(use?.signal ? { signal: use.signal } : {}),
			});
			const text = await reply.text();
			if (!reply.ok) return `Error ${reply.status}: ${text}`;
			if (!tool.annotations.readOnlyHint) router.refresh();
			return text;
		};

		const tools: CdlTools = {
			list: async () => structuredClone(await list()),
			async run(name, input = {}) {
				const tool = (await list()).find((one) => one.name === name);
				if (!tool) throw new Error(`Unknown tool: ${name}`);
				return call(tool, input);
			},
		};
		(window as { cdlTools?: CdlTools }).cdlTools = tools;

		const context = ((document as { modelContext?: ModelContext })
			.modelContext ??
			(navigator as { modelContext?: ModelContext }).modelContext) as
			ModelContext | undefined;
		if (context?.registerTool)
			void (async () => {
				for (const tool of await list()) {
					try {
						await context.registerTool(
							{ ...tool, execute: (input, use) => call(tool, input, use) },
							{ signal },
						);
					} catch {
						// Already offered (a page drawn twice) or refused: the rest still go.
					}
				}
			})().catch(() => {
				// Signed out meanwhile, or the page left: nothing to offer.
			});

		return () => {
			controller.abort();
			const own = window as { cdlTools?: CdlTools };
			if (own.cdlTools === tools) delete own.cdlTools;
		};
	}, [router]);
	return null;
}
