# Contributing

Setup, the repo layout and the checks to run before you push are in the [README](README.md#run-it).

## Working on an issue

`status:in-progress` means somebody is working on the issue **right now**. [Issues being worked on now](https://github.com/renowntf/renown/issues?q=is%3Aopen+label%3Astatus%3Ain-progress).

- Put the label on when you start, with a one-line comment: who, and what comes first.
- Take it off when you stop, get blocked or finish. Use `status:blocked` with the reason when the issue waits on something.
- Merged but not live keeps the label until it is live; then the issue closes with proof.
- After 24 hours with no comment, commit, pull request or label change on the issue, the label comes off by itself ([`stale-in-progress.yml`](.github/workflows/stale-in-progress.yml)).
