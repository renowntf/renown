// Admin tunables: the numbers, switches and lines of Renown an admin can
// change from the admin panel, without a code update.
//
// Every section declares its fields (kind, range, default). The
// defaults are read from the constants the rules already use, so with no
// overrides nothing changes. The admin config keeps only what an admin set
// (`tunables: { [section]: { [key]: value } }`); effectiveTunables() lays
// that over the defaults. The API reads the effective values for payouts,
// goals, caps, prices and the season schedule; the site gets the public
// ones from GET /api/renown/tunables; game servers get the plugin ones in
// their sync answer and apply them over their cvars.
//
// The money rule holds: nothing here is sold, and nothing here changes how a
// merc fights. No secret ever goes in a tunable.
//
// The boss fights have their own override layer, by boss id, in
// tunables-bosses.ts.
//
// The parts, each in its own module, re-exported here as one public API:
//   tunables-fields.ts       the shapes (fields, sections, values, overrides)
//   tunables-sections*.ts    every section and DEFAULT_TUNABLES
//   tunables-field-check.ts  one value against its field
//   tunables-values.ts       the values in force, checks, changes, public part
//   tunables-plugin.ts       what game servers get
//   tunables-progression.ts, tunables-duty.ts, tunables-bounties.ts,
//   tunables-seasons.ts      the rules, with the values in force

export * from "./tunables-bounties";
export * from "./tunables-duty";
export * from "./tunables-field-check";
export * from "./tunables-fields";
export * from "./tunables-plugin";
export * from "./tunables-progression";
export * from "./tunables-seasons";
export * from "./tunables-sections";
export { DUTY_REROLLS_CEILING } from "./tunables-sections-duty";
export {
	METAL_PRICED_ITEM_IDS,
	SEASON_THEME_IDS,
} from "./tunables-sections-seasons";
export * from "./tunables-values";
