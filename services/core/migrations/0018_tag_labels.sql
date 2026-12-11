-- A tag's and a tag group's labels in any language the code builds: one JSON
-- object keyed by language code, filled from the two columns there were. The
-- old columns (label_en, label_he) stay, NOT NULL as they are, and every
-- write still fills them; a later migration drops them.
ALTER TABLE tags ADD COLUMN labels TEXT;
ALTER TABLE tag_namespaces ADD COLUMN labels TEXT;

-- Both columns become labels, with one exception. In a library of one
-- language a moderator wrote one label and the release before copied it into
-- the other column. That copy is not a label anybody wrote: kept as one, it
-- would stay behind at the next rename. So a tag a moderator made, with the
-- same words in both columns, in a library of one language, keeps that one
-- language only. The tags every library starts with keep both.
UPDATE tags SET labels = CASE
	WHEN builtin = 0 AND label_en = label_he
	 AND (SELECT languages_offered FROM communities LIMIT 1) IN ('en', 'he')
	THEN json_object((SELECT languages_offered FROM communities LIMIT 1), label_en)
	ELSE json_object('en', label_en, 'he', label_he) END;
UPDATE tag_namespaces SET labels = CASE
	WHEN builtin = 0 AND label_en = label_he
	 AND (SELECT languages_offered FROM communities LIMIT 1) IN ('en', 'he')
	THEN json_object((SELECT languages_offered FROM communities LIMIT 1), label_en)
	ELSE json_object('en', label_en, 'he', label_he) END;

-- The release before this one writes only the old columns. Should a library
-- be rolled back to it, a tag it adds or renames keeps its labels in step, so
-- the next release shows what the moderator wrote, not what was there before.
-- A write that brings its own labels is left alone.
CREATE TRIGGER tags_labels_from_old_insert AFTER INSERT ON tags
WHEN NEW.labels IS NULL
BEGIN
	UPDATE tags SET labels = json_object('en', NEW.label_en, 'he', NEW.label_he) WHERE id = NEW.id;
END;

CREATE TRIGGER tags_labels_from_old_update AFTER UPDATE OF label_en, label_he ON tags
WHEN NEW.labels IS OLD.labels AND (NEW.label_en IS NOT OLD.label_en OR NEW.label_he IS NOT OLD.label_he)
BEGIN
	UPDATE tags SET labels = json_patch(
		CASE WHEN json_valid(NEW.labels) THEN NEW.labels ELSE '{}' END,
		json_object('en', NEW.label_en, 'he', NEW.label_he)
	) WHERE id = NEW.id;
END;

CREATE TRIGGER tag_namespaces_labels_from_old_insert AFTER INSERT ON tag_namespaces
WHEN NEW.labels IS NULL
BEGIN
	UPDATE tag_namespaces SET labels = json_object('en', NEW.label_en, 'he', NEW.label_he) WHERE id = NEW.id;
END;

CREATE TRIGGER tag_namespaces_labels_from_old_update AFTER UPDATE OF label_en, label_he ON tag_namespaces
WHEN NEW.labels IS OLD.labels AND (NEW.label_en IS NOT OLD.label_en OR NEW.label_he IS NOT OLD.label_he)
BEGIN
	UPDATE tag_namespaces SET labels = json_patch(
		CASE WHEN json_valid(NEW.labels) THEN NEW.labels ELSE '{}' END,
		json_object('en', NEW.label_en, 'he', NEW.label_he)
	) WHERE id = NEW.id;
END;
