/**
 * No crawler is welcome in a library: it is a neighbourhood's, found by
 * invitation. Only the project's front door, on the bare domain, is public.
 * The pages also say `noindex, nofollow` (proxy.ts), for anything that
 * reaches one through somebody else's link.
 *
 * One exception: an agent that fetches a page only because a person asked it
 * to, right then (ChatGPT-User, Claude-User and the like), may read what
 * anybody may read, so a member asking "how do I connect you to my
 * library?", or handing it a book's address, gets an answer. These pages
 * hold no member's data and need no sign-in: the front door, with the
 * shelves as a visitor sees them; how to connect (/connect,
 * /developers redirects there), what the library is and promises (/about,
 * /terms, /privacy, and each one's Markdown: an Allow is a prefix, so
 * /about covers /about.md), a shared book's public card (/works/ and its
 * Markdown, /works.md/), llms.txt, the discovery documents under
 * /.well-known/ and the API's own description. Everything else stays
 * closed to it too.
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

const OPEN_PATHS = [
	// The front door and nothing under it: `$` ends the match (RFC 9309).
	"/$",
	"/connect",
	"/developers",
	"/about",
	"/terms",
	"/privacy",
	"/works/",
	"/works.md/",
	"/llms.txt",
	"/.well-known/",
	"/api/v1/openapi.json",
] as const;

const ROBOTS = [
	...USER_TRIGGERED_AGENTS.map((agent) => `User-agent: ${agent}`),
	// Content Signals (contentsignals.org): read to answer the person who
	// asked, never for search or training.
	"Content-Signal: search=no, ai-input=yes, ai-train=no",
	...OPEN_PATHS.map((path) => `Allow: ${path}`),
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
