# @amajorai/gamecloud (build copy)

The Alchemy Game Cloud SDK, version 0.1.0, as built from `packages/sdk` of the
Alchemy repository. Renown uses it to wake game servers for the queue (see
`apps/server/src/services/alchemy-fleet.ts`).

The files in `lib` are the unchanged build output. Do not edit them. The
command line tool of the SDK is left out, because Renown does not use it.

## Replacing this copy

The SDK is not on npm yet. When it is:

1. Delete this folder.
2. In `apps/server/package.json`, change `"@amajorai/gamecloud"` from
   `workspace:*` to the released version.
3. Run `bun install`.

To update the copy before that, build the SDK (`bun run build` in
`packages/sdk` of Alchemy) and copy `dist/index.mjs`, `dist/index.d.mts` and
the `dist/client-*.mjs` file it imports into `lib`.
