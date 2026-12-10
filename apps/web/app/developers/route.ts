/**
 * Where a developer, or an agent, looks first. The API, the MCP server,
 * WebMCP and webhooks are all set up on /connect, so this is a permanent
 * redirect there rather than a second page to keep in step.
 */
function toConnect(): Response {
	return new Response(null, { status: 308, headers: { location: "/connect" } });
}

export { toConnect as GET, toConnect as HEAD };
