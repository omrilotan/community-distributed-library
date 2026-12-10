-- A loan can end with the item given to the borrower. SQLite cannot widen a
-- CHECK in place, so loans is rebuilt: the same columns, constraints and
-- indexes, 'given' among the outcomes, and the four columns a proposal to give
-- needs. Tables that refer to loans(id) keep referring to it by name; the
-- foreign key check waits until the rebuilt table is back, and the rows go
-- back into a table that is itself called loans (rows put in under another
-- name and renamed would leave the check counting them as missing).
--
-- Dropping loans deletes its rows first, and held_notices says ON DELETE
-- CASCADE, so every held notice would go with them (deferring the foreign
-- key check does not stop that). They wait in a scratch table meanwhile.
PRAGMA defer_foreign_keys = on;

CREATE TABLE held_notices_keep AS SELECT id, loan_id, message, send_at FROM held_notices;
CREATE TABLE loans_keep AS SELECT * FROM loans;

DROP TABLE loans;
CREATE TABLE loans (
	id               TEXT PRIMARY KEY,
	copy_id          TEXT NOT NULL REFERENCES copies(id),
	borrower_id      TEXT NOT NULL REFERENCES members(id),
	lender_id        TEXT NOT NULL REFERENCES members(id),
	community_id     TEXT NOT NULL REFERENCES communities(id),
	status           TEXT NOT NULL CHECK (status IN
		('requested', 'accepted', 'declined', 'active', 'completed', 'cancelled', 'lost')),
	outcome          TEXT CHECK (outcome IN ('returned', 'relayed', 'lost', 'cancelled', 'given')),
	message          TEXT,
	requested_at     INTEGER NOT NULL,
	decided_at       INTEGER,
	started_at       INTEGER,
	due_at           INTEGER,
	closed_at        INTEGER,
	previous_loan_id TEXT REFERENCES loans(id),
	borrower_nudged_at INTEGER,
	lender_nudged_at INTEGER,
	reminded_unanswered_at INTEGER,
	reminded_due_at  INTEGER,
	reminded_overdue_at INTEGER,
	escalated_at     INTEGER,
	relay_from       TEXT REFERENCES members(id),
	extensions       INTEGER NOT NULL DEFAULT 0,
	quantity         INTEGER NOT NULL DEFAULT 1 CHECK (quantity >= 1),
	of_set           INTEGER NOT NULL DEFAULT 0 CHECK (of_set IN (0, 1)),
	lost_mark        TEXT,
	relay_nudged_at  INTEGER,
	give             INTEGER NOT NULL DEFAULT 0 CHECK (give IN (0, 1)),
	give_proposed_by TEXT REFERENCES members(id),
	give_proposed_at INTEGER,
	give_note        TEXT
);

INSERT INTO loans (
	id, copy_id, borrower_id, lender_id, community_id, status, outcome, message,
	requested_at, decided_at, started_at, due_at, closed_at, previous_loan_id,
	borrower_nudged_at, lender_nudged_at, reminded_unanswered_at, reminded_due_at,
	reminded_overdue_at, escalated_at, relay_from, extensions, quantity, of_set,
	lost_mark, relay_nudged_at
)
SELECT
	id, copy_id, borrower_id, lender_id, community_id, status, outcome, message,
	requested_at, decided_at, started_at, due_at, closed_at, previous_loan_id,
	borrower_nudged_at, lender_nudged_at, reminded_unanswered_at, reminded_due_at,
	reminded_overdue_at, escalated_at, relay_from, extensions, quantity, of_set,
	lost_mark, relay_nudged_at
FROM loans_keep;
DROP TABLE loans_keep;

INSERT INTO held_notices (id, loan_id, message, send_at)
SELECT id, loan_id, message, send_at FROM held_notices_keep;
DROP TABLE held_notices_keep;

CREATE INDEX loans_borrower ON loans(borrower_id, status);
CREATE INDEX loans_lender ON loans(lender_id, status);
CREATE INDEX loans_due ON loans(due_at) WHERE status = 'active';
CREATE INDEX loans_relay ON loans(relay_from, status);
CREATE INDEX loans_copy ON loans(copy_id, status);
CREATE UNIQUE INDEX loans_one_active_per_copy ON loans(copy_id)
	WHERE status = 'active' AND of_set = 0;
CREATE UNIQUE INDEX loans_one_pending_per_copy ON loans(copy_id)
	WHERE status IN ('requested', 'accepted') AND of_set = 0;
CREATE INDEX loans_open_of_copy ON loans(copy_id, status) WHERE of_set = 1;
CREATE UNIQUE INDEX loans_one_open_set_loan_per_borrower ON loans(copy_id, borrower_id)
	WHERE of_set = 1 AND status IN ('requested', 'accepted', 'active');
CREATE INDEX loans_accepted_waiting ON loans(decided_at) WHERE status = 'accepted';
CREATE INDEX loans_open_by_community ON loans(community_id)
	WHERE status IN ('requested', 'accepted', 'active');
CREATE INDEX loans_requested_waiting ON loans(requested_at) WHERE status = 'requested';
-- The gift_unfinished check: gifts handed over and still open.
CREATE INDEX loans_give_active ON loans(started_at) WHERE give = 1 AND status = 'active';

-- A copy can be paused for a while, and given away at the end of a loan.
ALTER TABLE copies ADD COLUMN paused_until INTEGER;
ALTER TABLE copies ADD COLUMN pause_extensions INTEGER NOT NULL DEFAULT 0;
-- When its owner was told it is about to go back on the shelf (re-armed by a later date).
ALTER TABLE copies ADD COLUMN shelf_notice_at INTEGER;
ALTER TABLE copies ADD COLUMN give_away INTEGER NOT NULL DEFAULT 0 CHECK (give_away IN (0, 1));
ALTER TABLE copies ADD COLUMN given_from_loan TEXT REFERENCES loans(id);
-- The gift_not_back check, and the daily pass that puts given items back.
CREATE INDEX copies_paused_until ON copies(paused_until) WHERE paused_until IS NOT NULL;

-- An offer on an ask can be an offer to give.
ALTER TABLE ask_offers ADD COLUMN give INTEGER NOT NULL DEFAULT 0 CHECK (give IN (0, 1));
