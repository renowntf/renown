# Two-step sign-in: internal notes

Staff (admins and mods) need an authenticator app or a passkey. Players may set one up too; nothing asks them to. No codes by email or text.

The words the API and the site share are in `packages/game-data/src/second-step.ts`. Better Auth keeps the methods (`packages/auth/src/lib/second-step*.ts`). The admin routes are guarded in `apps/server/src/second-step-guard.ts`, which `admin-access.ts` calls for every one of them.

## The rules

- **To open the admin pages** a staff account passes its second step once per sign-in. Steam sign-in alone does not count.
- **Critical actions** ask again, then stay quiet for 30 minutes on that session. The 30 minutes count from the confirmation and do not slide.
- **Always asked**: changing a role, changing a game server admin, resetting someone's two-step sign-in, adding or removing one's own methods once one exists, new recovery codes, connecting Steam, changing the sign-in email. Each confirmation counts for one named action, once, for two minutes.
- **Connecting Steam** (`/api/auth/steam?link=1`) uses its confirmation when the trip to Steam starts. The site asks before it leaves; an address opened without one leads to `/account` with the words for it. Accounts without a second step go straight to Steam.
- **Adding the first method** needs a sign-in from the last hour.
- **Wrong codes** count. After too many the account waits 15 minutes. A code works once.

| Critical | Not critical |
| --- | --- |
| The season's configuration, rotations and tunables; surges; the server cap and server access; the CSV of enlisted players | Reading pages; one ban or mute, and lifting it; answering reports; announcements |

There is no admin route yet that gives items or currency, bans many at once or touches payments or keys. One that does is critical.

A new admin route calls `requireArea`, `requireAdmin` or `requireStaff` first, and passes `"critical"` when it belongs in the left column. `second-step-guard-routes.test.ts` runs over every admin route in `openapi/excluded.ts` and fails for one without the guard.

## Without one

The rule is on for everyone, with no date and no switch. Staff with nothing set up get a 403 with `second_step_setup` from every admin route. The site then shows the setup in place of the admin page they opened, at the same address, and nobody is locked out:

- With an authenticator, ten recovery codes stay on show until they press "I saved them". Then the page they wanted opens. A passkey opens it at once.
- When the sign-in is more than an hour old, they sign in again first and come back to that page.
- A reload before the first code starts the setup over.
- The rest of the site works without it.

`tools/staff-step-check.ts` walks this in CI, in a real browser, with an authenticator.

## Lost device

1. **A recovery code.** Ten are shown when the authenticator is set up; each works once.
2. **An admin's reset**, on the Team page, with a reason. It takes away the authenticator, passkeys and recovery codes and signs the person out everywhere. They are told.
3. **The only admin**: someone with access to the host runs this in the API's container.

```sh
bun apps/server/src/recover-second-step.ts <Steam ID> "<why>"
bun apps/server/src/recover-second-step.ts <Steam ID> "<why>" --yes
```

The first shows whose account it is and changes nothing. The second does what the reset above does. The person then signs in with Steam and sets it up again within the hour.

## Jobs and bots

Game servers, the Discord bot and scheduled jobs use their own keys and never a staff session. They do not pass this guard, and their keys open no admin route.

## What is logged

`renown_second_step_log` holds method changes, failed checks, locks, recovery codes used, confirmations and every critical action: who, what and when, never a code or an address. Resets and role changes are also in the staff log on the Team page, with the reason.

## A stolen Steam account

Staff sign in with Steam, so a thief with the Steam account gets a session, but not the admin pages: those need the authenticator or the passkey. In the game, though, admin rights follow the Steam ID alone. Whoever plays on a stolen admin's Steam account can use that admin's SourceMod commands on the servers in their list: kick, ban, change map, and with root everything. Take the person off the game server admins at once; the site's second step does not protect that.
