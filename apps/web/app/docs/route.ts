/** Another first guess for the developer resources: see ../developers. */
function toConnect(): Response {
	return new Response(null, { status: 308, headers: { location: "/connect" } });
}

export { toConnect as GET, toConnect as HEAD };
