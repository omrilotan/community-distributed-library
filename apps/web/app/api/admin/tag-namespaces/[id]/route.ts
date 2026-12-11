import { core } from "../../../../../lib/core.ts";
import { formReply } from "../../../../../lib/form-reply.ts";
import { labelsFrom } from "../../../../../lib/tag-form.ts";

/** Rename a label group, in the languages the library offers. */
export async function POST(
	request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const form = await request.formData();
	const { status } = await core(
		`/v1/admin/tag-namespaces/${encodeURIComponent(id)}`,
		{
			method: "PATCH",
			body: JSON.stringify({ labels: labelsFrom(form, "label") }),
		},
	);
	return formReply(
		request,
		status === 401
			? "/login"
			: status === 204
				? "/admin/tags?saved=1"
				: "/admin/tags?error=1",
		status === 204,
	);
}
