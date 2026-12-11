# Delivery degraded

**From:** the weekly digest and the ops tools: `emails_given_up` (emails dropped after five tries),
`webhooks_failing` (deliveries failed for good), `invite_join_untold` (its own section below) or
`push_gone` (browsers that threw a subscription away, for information).

**Means:** some members missed a message, or a member's webhook stopped working.

## First look

- **Observability**, `event` = `email.given_up` or `email.send_failed`, and `push.rejected` by
  `status`.
- `webhook_deliveries` with `status = 'failed'`: `last_status` and `last_error` say why. A hook
  that keeps failing switches itself off; its owner sees why on `/connect`.

## Safe now

- Nothing: given-up emails are gone, and members see the same news in the app.

## Fix prompt notes

Add after step 1: "A receiver that answers 4xx or times out is the receiver's problem. Only a
failure in how core builds or signs the delivery is ours."

## invite_join_untold

**Means:** a neighbour joined from a one-person invite in the last day, and core did not try to
tell whoever invited them. The neighbour is a member and nothing is lost; the inviter still sees
them under their invites in settings.

**First look:** **Observability**, `event` = `invite.join_tell_failed` (carries the invite's id and
the error) around the time of the join. With none, look for `invite.join_told` for that invite: if
it is there, only the kept notice is missing (`notify.notice_not_kept`).

**Usual causes:** core released before notify, so notify refused a kind it did not know; the
release before this one was running when the neighbour joined (the count then clears within a day).

**Safe now:** nothing to do for members. Do not send the message by hand.

**Fix prompt:** the note above about receivers does not apply. Start from the error on
`invite.join_tell_failed`, and write a test in `services/core/src/invite-joined.test.ts` that fails
the same way.
