import type { TagDefinition, TagNamespace, Vocabulary } from "@cdl/contracts";
import { languages } from "@cdl/languages";

/** A tag or a tag group with the one label this reader is shown. */
export type Named<T> = T & { label: string };

/** The vocabulary as a page shows it: every tag and group already named. */
export interface Vocab {
	namespaces: Named<TagNamespace>[];
	tags: Named<TagDefinition>[];
}

/**
 * Names every tag and group for one reader, once, so no component chooses
 * between languages: the reader's language, else the one the library opens
 * in, else English, else any label there is (packages/languages, `tag`).
 */
export function named(
	vocabulary: Vocabulary,
	locale: string,
	opensIn: string,
): Vocab {
	const wanted = [locale, opensIn];
	return {
		namespaces: vocabulary.namespaces.map((namespace) => ({
			...namespace,
			label: languages.tag(namespace.id, namespace.labels, wanted),
		})),
		tags: vocabulary.tags.map((tag) => ({
			...tag,
			label: languages.tag(tag.slug, tag.labels, wanted),
		})),
	};
}
