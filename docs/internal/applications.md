# Applications: internal notes

A merc applies as moderator or creator at `/apply`. Staff answer in Admin, Applications. An accepted application gives no rights: an admin adds a moderator by hand on the Players page.

The rules are in `packages/game-data/src/applications.ts`, the server side in `apps/server/src/applications/`.

## The rules

- **Needs**: hours played, account age and days without a ban, per role. The server checks them against its own records when the page opens and again when the form is sent. A need of 0 is left out.
- **One at a time**: one application waits per merc, whatever the role.
- **Waiting time**: after any answer, that many days before the next one for the same role.
- **Closed**: a role can stop taking applications. The ones that wait stay in the queue.

| Role | Hours | Account | No ban for | Waiting time |
| --- | --- | --- | --- | --- |
| Moderator | 20 | 30 days | 90 days | 30 days |
| Creator | 2 | 7 days | 30 days | 14 days |

These are the numbers until an admin sets others in Admin, Applications, Limits.

A ban that staff lifted is deleted, so it does not count. A ban that ran out counts from the day it ended.

## Who answers

| | Mod | Admin |
| --- | --- | --- |
| Read the queue and the limits | yes | yes |
| Answer a creator | yes | yes |
| Answer a moderator | no | yes |
| Change the limits | no | yes |

Nobody answers their own. A decline needs a reason, and the merc reads it. They get one notification; a push on the phone leaves the reason out.

## Records

- `renown_applications`: one document each, `_id` `<steam id>-<n>`. Two sent at once have the same id, so one stays. An answer lands only on one that waits.
- `renown_application_limits`: one document, `limits`, with who changed it last.

## Another queue

`review-queue.tsx` in the admin components is the list with Accept, Decline and the reason. A new kind of item gives it a path, a parser and its own words. On the server, `review-answer.ts` reads the answer.

## See it without an account

`MOCK_SIGNED_IN=1 MOCK_STAFF=admin bun tools/dev-mock-api.ts`, with `MOCK_APPLY` for where the merc stands (`tools/dev-mock-applications.ts`).
