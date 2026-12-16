# Security

## Reporting a vulnerability

Please report security problems privately, not in a public issue, pull
request or Discord channel.

Use GitHub's private vulnerability reporting: open the repository's
**Security** tab and press **Report a vulnerability**, or go straight to
<https://github.com/renowntf/renown/security/advisories/new>.

Tell us what you found, where, and how to reproduce it. A short proof of
concept helps. Please do not access other players' accounts or data beyond
what you need to show the problem, and give us a chance to fix it before you
share it publicly.

## Scope

In scope:

- The renown.tf website and its API.
- The game server plugins in this repository (`game/`).
- The tools in this repository (`tools/`).

Out of scope:

- Team Fortress 2 itself. Report problems in the game to Valve.
- Third-party SourceMod plugins under
  `game/tf/addons/sourcemod/scripting/third_party/`. Report those to their
  authors.
- Denial of service by flooding a site, API or game server with traffic.

## Supported versions

Only the latest `master` is supported. It deploys continuously, so fixes go
out there and older versions are not patched.
