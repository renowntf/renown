// Admin's boss fights: overrides on top of the built-in community goals.
//
// The built-in rotation (community-goals-rotation.ts: 12 weekly bosses, 7
// season bosses) and the listed goals (community-goals-smissmas.ts, or
// Admin's own list) stay the defaults. Admin's edits are kept by boss id, so
// a code update to a boss never wipes them, and deleting an id's entry is
// "Reset to default":
// - a rotation boss goes by its robot id ("captain-punch"), a listed goal
//   by its goal id ("smissmas-2026-season");
// - bosses[id].patch edits any number, mechanic, order, penalty, vote,
//   reward, contributor tier and text of the fight it builds;
// - bosses[id].enabled false takes it out (a rotation boss leaves the
//   roster, a listed goal leaves the list and the rotation fills its time);
// - custom: bosses of Admin's own, built by the rotation's rules from a
//   card, a kit and a second phase, then patched like any other;
// - order: the roster in a fixed order, one boss a round, in place of the
//   seeded draw;
// - pins: a boss for one given week (its Tuesday) or season (its number).
//   A listed goal that runs then still wins; disable it to free the week.
//
// The checks are the community goal rules' own (validateCommunityGoal), on
// the fight each edit would build. previewBossFight runs a fight at planned
// paces with the same code the API settles it with.
//
//
// The parts, re-exported here as one public API:
//   tunables-bosses-types.ts    the override shapes
//   tunables-bosses-patch.ts    one patch on one fight
//   tunables-bosses-roster.ts   who a round picks, and the rotation hooks
//   tunables-bosses-list.ts     the list Admin sees
//   tunables-bosses-checks.ts   the checks of Admin's layer
//   tunables-bosses-preview.ts  a fight at planned paces, a fight at a time

export * from "./tunables-bosses-checks";
export * from "./tunables-bosses-list";
export * from "./tunables-bosses-patch";
export * from "./tunables-bosses-preview";
export {
	bossRotationHooks,
	pickRotationBoss,
	rotationBossId,
	withBossOverrides,
	withListedBossOverrides,
} from "./tunables-bosses-roster";
export * from "./tunables-bosses-types";
