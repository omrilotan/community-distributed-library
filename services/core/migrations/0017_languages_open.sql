-- A library's languages, without the checks that name English and Hebrew: the
-- languages a library may offer are the ones the code builds
-- (packages/languages), and that list can grow. The old columns (languages,
-- default_locale) stay as they are, for the release before to read; a later
-- migration drops them. A new library offers English until it is told more.
ALTER TABLE communities ADD COLUMN languages_offered TEXT NOT NULL DEFAULT 'en';
ALTER TABLE communities ADD COLUMN language_default TEXT NOT NULL DEFAULT 'en';
UPDATE communities SET languages_offered = languages, language_default = default_locale;
