/**
 * A form's answer. A plain submit gets a redirect, as a form always has; a
 * form sent in the background (app/async-forms.tsx sets the header) gets the
 * same outcome as JSON, so the page can stay where it is.
 */
export const BACKGROUND_HEADER = "x-cdl-form";

export function formReply(
	request: Request,
	location: string,
	ok: boolean,
): Response {
	if (request.headers.get(BACKGROUND_HEADER) === "background") {
		return Response.json(
			{ ok, location },
			{ status: ok ? 200 : 400, headers: { "cache-control": "no-store" } },
		);
	}
	return seeOther(location);
}

/**
 * What a form handler answers once it is done: go and read this page. 303,
 * so the browser fetches it with GET whatever the form's method was.
 */
export function seeOther(location: string, headers?: HeadersInit): Response {
	const all = new Headers(headers);
	all.set("location", location);
	return new Response(null, { status: 303, headers: all });
}

/**
 * Where a form goes once core has answered: to sign in again when the
 * session is gone (401), to `done` when core answered `expected`, and to
 * `failed` for anything else.
 */
export function settled(
	status: number,
	expected: number,
	done: string,
	failed: string,
): Response {
	return seeOther(
		status === 401 ? "/login" : status === expected ? done : failed,
	);
}
