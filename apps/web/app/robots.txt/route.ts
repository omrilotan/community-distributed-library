/**
 * No crawler is welcome in a library: it is a neighbourhood's, found by
 * invitation. Only the project's front door, on the bare domain, is public.
 * The pages also say `noindex, nofollow` (proxy.ts), for anything that
 * reaches one through somebody else's link.
 *
 * One exception: an agent that fetches a page only because a person asked it
 * to, right then (ChatGPT-User, Claude-User and the like), may read the
 * public how-to pages, so a member asking "how do I connect you to my
 * library?" gets an answer. These pages hold no member's data and need no
 * sign-in: how to connect (/connect, /developers redirects there), what the
 * library is (/about), llms.txt, the discovery documents under /.well-known/
 * and the API's own description. Everything else stays closed to it too.
 * Search and training crawlers (GPTBot, ClaudeBot, OAI-SearchBot,
 * PerplexityBot and the rest) fall under `*`.
 */
const USER_TRIGGERED_AGENTS = [
	"ChatGPT-User",
	"Claude-User",
	"Perplexity-User",
	"MistralAI-User",
	"Meta-ExternalFetcher",
] as const;

const HOW_TO_PATHS = [
	"/connect",
	"/developers",
	"/about",
	"/llms.txt",
	"/.well-known/",
	"/api/v1/openapi.json",
] as const;

const ROBOTS = [
	...USER_TRIGGERED_AGENTS.map((agent) => `User-agent: ${agent}`),
	// Content Signals (contentsignals.org): read to answer the person who
	// asked, never for search or training.
	"Content-Signal: search=no, ai-input=yes, ai-train=no",
	...HOW_TO_PATHS.map((path) => `Allow: ${path}`),
	"Disallow: /",
	"",
	"User-agent: *",
	// For a crawler that reads past the Disallow: nothing here is for search,
	// an AI's answers or training.
	"Content-Signal: search=no, ai-input=no, ai-train=no",
	"Disallow: /",
	"",
].join("\n");

export function GET(): Response {
	return new Response(ROBOTS, {
		headers: {
			"content-type": "text/plain; charset=utf-8",
			"cache-control": "public, max-age=86400",
		},
	});
}
