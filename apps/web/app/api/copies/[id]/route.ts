import type { CoverUploadResponse } from "@cdl/contracts";
import { core } from "../../../../lib/core.ts";
import { uploadPhotos } from "../../../../lib/photos.ts";
import { lendingFields } from "../../../../lib/lending-choice.ts";

/**
 * Save edits. A new cover goes through /v1/covers first, like a new listing.
 * A given item's pause has its own three levers (`pause`): lend it now,
 * keep it to myself, push the date back.
 */
export async function POST(
	request: Request,
	context: { params: Promise<{ id: string }> },
): Promise<Response> {
	const { id } = await context.params;
	const back = `/shelf/${encodeURIComponent(id)}`;
	const form = await request.formData();

	const pause = form.get("pause");
	if (pause !== null) {
		if (pause !== "lend" && pause !== "keep" && pause !== "extend")
			return redirect(`${back}?error=1`);
		const copy = `/v1/copies/${encodeURIComponent(id)}`;
		const { status, body } =
			pause === "extend"
				? await core<{ title?: string }>(`${copy}/pause/extend`, {
						method: "POST",
					})
				: await core<{ title?: string }>(copy, {
						method: "PATCH",
						// Kept to myself is still listed, never lent.
						body: JSON.stringify({
							lending: pause === "lend" ? "lendable" : "reference",
						}),
					});
		if (status === 401) return redirect("/login");
		if (status === 204)
			return redirect(`${back}?saved=${encodeURIComponent(pause)}`);
		// Core will not let it be kept while a neighbour waits for it.
		if (status === 409)
			return redirect(
				`${back}?error=${pause === "extend" ? "extend" : body?.title === "Someone is waiting" ? "waiting" : "locked"}`,
			);
		return redirect(`${back}?error=1`);
	}

	let coverUrl: string | undefined;
	const cover = form.get("cover");
	if (cover instanceof File && cover.size > 0) {
		const upload = new FormData();
		upload.set("file", cover, cover.name);
		const stored = await core<CoverUploadResponse>("/v1/covers", {
			method: "POST",
			body: upload,
		});
		if (stored.status !== 201) return redirect(`${back}?error=cover`);
		coverUrl = stored.body.coverUrl;
	}

	const title = String(form.get("title") ?? "").trim();
	const authors = String(form.get("authors") ?? "")
		.split(",")
		.map((author) => author.trim())
		.filter(Boolean);
	const loanDaysRaw = String(form.get("loanDays") ?? "").trim();
	// A thing's owner names it, counts it and describes it.
	const thing = form.get("kind") === "thing";
	const details = Object.fromEntries(
		["brand", "model", "included", "needs", "care", "link"]
			.map((key) => [key, String(form.get(key) ?? "").trim()])
			.filter(([, value]) => value),
	);
	const quantity = Number(form.get("quantity") ?? "");
	// A thing's photos, in the order the owner set: a kept one by its
	// address (only if still ticked), a new one by its place among the files.
	const added = thing ? await uploadPhotos(form.getAll("photos"), 4) : [];
	if (!added) return redirect(`${back}?error=cover`);
	const kept = form.getAll("keep").map(String);
	const order = String(form.get("order") ?? "")
		.split(" ")
		.filter(Boolean);
	const photos = thing
		? (order.length
				? order.flatMap((entry) => {
						if (entry.startsWith("kept:")) {
							const url = entry.slice(5);
							return kept.includes(url) ? [url] : [];
						}
						const photo = added[Number(entry.slice(4))];
						return entry.startsWith("new:") && photo ? [photo] : [];
					})
				: [...kept, ...added]
			).slice(0, 4)
		: [];

	// One lending question on the form, two fields in core.
	const picked = form.get("lending");
	// LEGACY until the form posts one choice: a ticked gift box on a lendable copy.
	const choice =
		picked === "lendable" && form.get("giveAway") === "on" ? "gift" : picked;
	const { status, body } = await core<{ title?: string }>(
		`/v1/copies/${encodeURIComponent(id)}`,
		{
			method: "PATCH",
			body: JSON.stringify({
				condition: String(form.get("condition") ?? "good"),
				...lendingFields(choice, form.get("lendingWas")),
				relayAllowed: form.get("relayAllowed") === "on",
				loanDays: loanDaysRaw ? Number(loanDaysRaw) : null,
				note: String(form.get("note") ?? "").trim() || null,
				...(coverUrl ? { coverUrl } : {}),
				...(title ? { title } : {}),
				...(authors.length ? { authors } : {}),
				...(thing
					? {
							details: Object.keys(details).length ? details : null,
							photos,
							// Absent while the item is out: the field is disabled.
							...(quantity >= 1 ? { quantity } : {}),
							// A set is never passed straight on.
							...(quantity > 1 ? { relayAllowed: false } : {}),
						}
					: {}),
			}),
		},
	);

	if (status === 401) return redirect("/login");
	if (status === 204) {
		// Tags belong to the book; the form carries them alongside the copy.
		const workId = String(form.get("workId") ?? "");
		if (workId) {
			await core(`/v1/works/${encodeURIComponent(workId)}/tags`, {
				method: "PUT",
				body: JSON.stringify({ tags: form.getAll("tags").map(String) }),
			});
		}
		return redirect(`${back}?saved=1`);
	}
	if (status === 409)
		return redirect(
			`${back}?error=${body?.title === "Someone is waiting" ? "waiting" : title || authors.length ? "shared" : "locked"}`,
		);
	return redirect(`${back}?error=1`);
}

function redirect(location: string): Response {
	return new Response(null, { status: 303, headers: { location } });
}
