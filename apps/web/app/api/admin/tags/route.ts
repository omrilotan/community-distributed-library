import { core } from "../../../../lib/core.ts";
import { labelsFrom } from "../../../../lib/tag-form.ts";

/**
 * A moderator adding a tag. The group is either one that exists, or — when
 * "new group" is chosen — the slug and its names given alongside.
 */
export async function POST(request: Request): Promise<Response> {
	const form = await request.formData();
	const text = (name: string) => String(form.get(name) ?? "").trim();
	const chosen = text("namespace");
	const namespace = chosen || text("newNamespace");
	const { status, body } = await core<{ tag: string }>("/v1/admin/tags", {
		method: "POST",
		body: JSON.stringify({
			namespace,
			value: text("value"),
			labels: labelsFrom(form, "label"),
			...(chosen
				? {}
				: { namespaceLabels: labelsFrom(form, "namespaceLabel") }),
		}),
	});
	return redirect(
		status === 401
			? "/login"
			: status === 201
				? `/admin/tags?added=${encodeURIComponent(body.tag)}`
				: status === 409
					? "/admin/tags?error=exists"
					: "/admin/tags?error=1",
	);
}

function redirect(location: string): Response {
	return new Response(null, { status: 303, headers: { location } });
}
