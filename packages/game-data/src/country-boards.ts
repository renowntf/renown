// Leaderboards by country. A merc's country is the one they pick on the site,
// else the country on their Steam profile. Only the 2-letter code is kept,
// never an IP address. A merc who hides it shows no flag anywhere and is left
// out of every country view. Every board (career, season, mission, map, wave,
// timed runs, level boards) takes the same country filter and the same
// Nations ranking, so the rules live here once.
// Keep this file the same in both worktrees.

import { positiveWhole } from "./lib/numbers";

/** The setting that hides a merc's country everywhere. */
export const COUNTRY_HIDDEN = "hidden";

/** A Nations score adds up this many of a country's best mercs. */
export const NATION_TOP_MERCS = 10;
/** A country needs this many mercs on a board to be ranked. */
export const NATION_MIN_MERCS = 3;
/** The Steam profile country is read again after this long. */
export const STEAM_COUNTRY_TTL_MS = 86_400_000;
/** A clear-time board scores the record holder this much. */
export const PACE_SCORE_MAX = 1000;

/** ISO 3166-1 alpha-2 codes with short English names. */
// biome-ignore format: a table, several countries per row
const COUNTRY_LIST: readonly (readonly [string, string])[] = [
	["AD", "Andorra"], ["AE", "United Arab Emirates"], ["AF", "Afghanistan"], ["AG", "Antigua and Barbuda"],
	["AI", "Anguilla"], ["AL", "Albania"], ["AM", "Armenia"], ["AO", "Angola"], ["AQ", "Antarctica"],
	["AR", "Argentina"], ["AS", "American Samoa"], ["AT", "Austria"], ["AU", "Australia"], ["AW", "Aruba"],
	["AX", "Aland Islands"], ["AZ", "Azerbaijan"], ["BA", "Bosnia and Herzegovina"], ["BB", "Barbados"],
	["BD", "Bangladesh"], ["BE", "Belgium"], ["BF", "Burkina Faso"], ["BG", "Bulgaria"], ["BH", "Bahrain"],
	["BI", "Burundi"], ["BJ", "Benin"], ["BL", "Saint Barthelemy"], ["BM", "Bermuda"], ["BN", "Brunei"],
	["BO", "Bolivia"], ["BQ", "Caribbean Netherlands"], ["BR", "Brazil"], ["BS", "Bahamas"], ["BT", "Bhutan"],
	["BV", "Bouvet Island"], ["BW", "Botswana"], ["BY", "Belarus"], ["BZ", "Belize"], ["CA", "Canada"],
	["CC", "Cocos Islands"], ["CD", "DR Congo"], ["CF", "Central African Republic"], ["CG", "Republic of the Congo"],
	["CH", "Switzerland"], ["CI", "Cote d'Ivoire"], ["CK", "Cook Islands"], ["CL", "Chile"], ["CM", "Cameroon"],
	["CN", "China"], ["CO", "Colombia"], ["CR", "Costa Rica"], ["CU", "Cuba"], ["CV", "Cape Verde"],
	["CW", "Curacao"], ["CX", "Christmas Island"], ["CY", "Cyprus"], ["CZ", "Czechia"], ["DE", "Germany"],
	["DJ", "Djibouti"], ["DK", "Denmark"], ["DM", "Dominica"], ["DO", "Dominican Republic"], ["DZ", "Algeria"],
	["EC", "Ecuador"], ["EE", "Estonia"], ["EG", "Egypt"], ["EH", "Western Sahara"], ["ER", "Eritrea"],
	["ES", "Spain"], ["ET", "Ethiopia"], ["FI", "Finland"], ["FJ", "Fiji"], ["FK", "Falkland Islands"],
	["FM", "Micronesia"], ["FO", "Faroe Islands"], ["FR", "France"], ["GA", "Gabon"], ["GB", "United Kingdom"],
	["GD", "Grenada"], ["GE", "Georgia"], ["GF", "French Guiana"], ["GG", "Guernsey"], ["GH", "Ghana"],
	["GI", "Gibraltar"], ["GL", "Greenland"], ["GM", "Gambia"], ["GN", "Guinea"], ["GP", "Guadeloupe"],
	["GQ", "Equatorial Guinea"], ["GR", "Greece"], ["GS", "South Georgia and the South Sandwich Islands"],
	["GT", "Guatemala"], ["GU", "Guam"], ["GW", "Guinea-Bissau"], ["GY", "Guyana"], ["HK", "Hong Kong"],
	["HM", "Heard Island and McDonald Islands"], ["HN", "Honduras"], ["HR", "Croatia"], ["HT", "Haiti"],
	["HU", "Hungary"], ["ID", "Indonesia"], ["IE", "Ireland"], ["IL", "Israel"], ["IM", "Isle of Man"],
	["IN", "India"], ["IO", "British Indian Ocean Territory"], ["IQ", "Iraq"], ["IR", "Iran"], ["IS", "Iceland"],
	["IT", "Italy"], ["JE", "Jersey"], ["JM", "Jamaica"], ["JO", "Jordan"], ["JP", "Japan"], ["KE", "Kenya"],
	["KG", "Kyrgyzstan"], ["KH", "Cambodia"], ["KI", "Kiribati"], ["KM", "Comoros"], ["KN", "Saint Kitts and Nevis"],
	["KP", "North Korea"], ["KR", "South Korea"], ["KW", "Kuwait"], ["KY", "Cayman Islands"], ["KZ", "Kazakhstan"],
	["LA", "Laos"], ["LB", "Lebanon"], ["LC", "Saint Lucia"], ["LI", "Liechtenstein"], ["LK", "Sri Lanka"],
	["LR", "Liberia"], ["LS", "Lesotho"], ["LT", "Lithuania"], ["LU", "Luxembourg"], ["LV", "Latvia"],
	["LY", "Libya"], ["MA", "Morocco"], ["MC", "Monaco"], ["MD", "Moldova"], ["ME", "Montenegro"],
	["MF", "Saint Martin"], ["MG", "Madagascar"], ["MH", "Marshall Islands"], ["MK", "North Macedonia"],
	["ML", "Mali"], ["MM", "Myanmar"], ["MN", "Mongolia"], ["MO", "Macao"], ["MP", "Northern Mariana Islands"],
	["MQ", "Martinique"], ["MR", "Mauritania"], ["MS", "Montserrat"], ["MT", "Malta"], ["MU", "Mauritius"],
	["MV", "Maldives"], ["MW", "Malawi"], ["MX", "Mexico"], ["MY", "Malaysia"], ["MZ", "Mozambique"],
	["NA", "Namibia"], ["NC", "New Caledonia"], ["NE", "Niger"], ["NF", "Norfolk Island"], ["NG", "Nigeria"],
	["NI", "Nicaragua"], ["NL", "Netherlands"], ["NO", "Norway"], ["NP", "Nepal"], ["NR", "Nauru"], ["NU", "Niue"],
	["NZ", "New Zealand"], ["OM", "Oman"], ["PA", "Panama"], ["PE", "Peru"], ["PF", "French Polynesia"],
	["PG", "Papua New Guinea"], ["PH", "Philippines"], ["PK", "Pakistan"], ["PL", "Poland"],
	["PM", "Saint Pierre and Miquelon"], ["PN", "Pitcairn Islands"], ["PR", "Puerto Rico"], ["PS", "Palestine"],
	["PT", "Portugal"], ["PW", "Palau"], ["PY", "Paraguay"], ["QA", "Qatar"], ["RE", "Reunion"], ["RO", "Romania"],
	["RS", "Serbia"], ["RU", "Russia"], ["RW", "Rwanda"], ["SA", "Saudi Arabia"], ["SB", "Solomon Islands"],
	["SC", "Seychelles"], ["SD", "Sudan"], ["SE", "Sweden"], ["SG", "Singapore"], ["SH", "Saint Helena"],
	["SI", "Slovenia"], ["SJ", "Svalbard and Jan Mayen"], ["SK", "Slovakia"], ["SL", "Sierra Leone"],
	["SM", "San Marino"], ["SN", "Senegal"], ["SO", "Somalia"], ["SR", "Suriname"], ["SS", "South Sudan"],
	["ST", "Sao Tome and Principe"], ["SV", "El Salvador"], ["SX", "Sint Maarten"], ["SY", "Syria"],
	["SZ", "Eswatini"], ["TC", "Turks and Caicos Islands"], ["TD", "Chad"], ["TF", "French Southern Territories"],
	["TG", "Togo"], ["TH", "Thailand"], ["TJ", "Tajikistan"], ["TK", "Tokelau"], ["TL", "Timor-Leste"],
	["TM", "Turkmenistan"], ["TN", "Tunisia"], ["TO", "Tonga"], ["TR", "Turkey"], ["TT", "Trinidad and Tobago"],
	["TV", "Tuvalu"], ["TW", "Taiwan"], ["TZ", "Tanzania"], ["UA", "Ukraine"], ["UG", "Uganda"],
	["UM", "U.S. Minor Outlying Islands"], ["US", "United States"], ["UY", "Uruguay"], ["UZ", "Uzbekistan"],
	["VA", "Vatican City"], ["VC", "Saint Vincent and the Grenadines"], ["VE", "Venezuela"],
	["VG", "British Virgin Islands"], ["VI", "U.S. Virgin Islands"], ["VN", "Vietnam"], ["VU", "Vanuatu"],
	["WF", "Wallis and Futuna"], ["WS", "Samoa"], ["YE", "Yemen"], ["YT", "Mayotte"], ["ZA", "South Africa"],
	["ZM", "Zambia"], ["ZW", "Zimbabwe"],
];

/** Every country a merc can pick, by code. */
export const COUNTRY_NAMES: Readonly<Record<string, string>> =
	Object.fromEntries(COUNTRY_LIST);

/** Every country code, in the order of the English names. */
export const COUNTRY_CODES: readonly string[] = [...COUNTRY_LIST]
	.sort((a, b) => a[1].localeCompare(b[1], "en"))
	.map(([code]) => code);

export function isCountryCode(value: unknown): value is string {
	return typeof value === "string" && Object.hasOwn(COUNTRY_NAMES, value);
}

/** A code as Steam or a person writes it ("sg", " SG "), or null. */
export function countryCodeOf(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const code = value.trim().toUpperCase();
	return isCountryCode(code) ? code : null;
}

export function countryName(code: string): string {
	return COUNTRY_NAMES[code] ?? code;
}

/** What a merc set on the site: a code, hidden, or null to use Steam's. */
export type CountrySetting = string | typeof COUNTRY_HIDDEN | null;

export function isCountrySetting(value: unknown): value is CountrySetting {
	return value === null || value === COUNTRY_HIDDEN || isCountryCode(value);
}

/** What the API keeps for one merc: codes only, each from its source. */
export interface StoredCountryFields {
	/** The merc's own choice on the site. */
	site?: unknown;
	/** Their Steam profile country, when they set one there. */
	steam?: unknown;
}

/**
 * The country a merc shows: their site choice, else their Steam profile's.
 * Null when they hid it or none is known.
 */
export function resolveCountry(
	stored: StoredCountryFields | null | undefined
): string | null {
	if (!stored) {
		return null;
	}
	if (stored.site === COUNTRY_HIDDEN) {
		return null;
	}
	return countryCodeOf(stored.site) ?? countryCodeOf(stored.steam);
}

/** The signed-in merc's own setting, from GET or PUT /api/renown/me/country. */
export interface MyCountryAnswer {
	/** The country shown on the boards; null when hidden or unknown. */
	country: string | null;
	hidden: boolean;
	/** Their site choice; null means "use my Steam profile". */
	setting: CountrySetting;
	/** The country on their Steam profile, so the site can say what null means. */
	steamCountry: string | null;
}

export function myCountryAnswer(
	stored: StoredCountryFields | null | undefined
): MyCountryAnswer {
	const site =
		stored?.site === COUNTRY_HIDDEN
			? COUNTRY_HIDDEN
			: countryCodeOf(stored?.site);
	return {
		country: resolveCountry(stored),
		hidden: site === COUNTRY_HIDDEN,
		setting: site,
		steamCountry: countryCodeOf(stored?.steam),
	};
}

export function parseMyCountry(value: unknown): MyCountryAnswer | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const row = value as Record<string, unknown>;
	const setting =
		row.setting === COUNTRY_HIDDEN
			? COUNTRY_HIDDEN
			: countryCodeOf(row.setting);
	return {
		country: setting === COUNTRY_HIDDEN ? null : countryCodeOf(row.country),
		hidden: setting === COUNTRY_HIDDEN,
		setting,
		steamCountry: countryCodeOf(row.steamCountry),
	};
}

// Filtering a board.

/** Any board entry: rank first, and the merc's country once the API adds it. */
export interface CountryRankedEntry {
	country?: string | null;
	rank: number;
}

/** The entries of one country, ranked again from 1 in the same order. */
export function onlyCountry<T extends CountryRankedEntry>(
	entries: readonly T[],
	code: string
): T[] {
	return entries
		.filter((entry) => entry.country === code)
		.map((entry, index) => ({ ...entry, rank: index + 1 }));
}

// The Nations board.

/**
 * How a board's value becomes a merc's Nations score, higher is better:
 * `value` uses it as it is (levels, waves), `pace` scores a clear time
 * against the board's record (1000 for the record, 500 for twice as slow),
 * `points` uses the timed-run points of the place the merc holds.
 */
export type NationScoreRule = "value" | "pace" | "points";

export function nationScore(
	rule: NationScoreRule,
	value: number,
	best: number
): number {
	if (!Number.isFinite(value) || value <= 0) {
		return 0;
	}
	if (rule === "pace") {
		return best > 0
			? Math.round((PACE_SCORE_MAX * Math.min(best, value)) / value)
			: 0;
	}
	return Math.floor(value);
}

/** One merc on a board, as the Nations ranking reads them. */
export interface NationCandidate {
	country: string | null;
	displayName: string;
	/** Higher is better: what `nationScore` gives. */
	score: number;
	steamId: string;
	unit: string;
	/** The board's own value, shown for the top merc. */
	value: number;
}

export interface NationTopMerc {
	displayName: string;
	steamId: string;
	unit: string;
	value: number;
}

export interface NationRow {
	country: string;
	/** Mercs of this country on the board. */
	mercs: number;
	name: string;
	rank: number;
	/** The sum of the best `NATION_TOP_MERCS` mercs' scores. */
	score: number;
	top: NationTopMerc;
}

export interface NationsAnswer {
	minMercs: number;
	nations: NationRow[];
	scope: string;
	scoreRule: NationScoreRule;
	topMercs: number;
}

/** A board entry as the Nations ranking reads it: any board's entries fit. */
export interface NationBoardEntry {
	country?: string | null;
	displayName: string;
	/** Clear times are scored against the record of the same group (a map and mode, a timed board). */
	group?: string;
	/** Timed-run points of the place the merc holds, for the `points` rule. */
	points?: number;
	steamId?: string;
	unit: string;
	value: number;
}

/** A board's entries as Nations candidates, scored by the board's rule. */
export function nationCandidates(
	entries: readonly NationBoardEntry[],
	rule: NationScoreRule
): NationCandidate[] {
	const records = new Map<string, number>();
	if (rule === "pace") {
		for (const entry of entries) {
			const key = entry.group ?? "";
			const held = records.get(key);
			if (entry.value > 0 && (held === undefined || entry.value < held)) {
				records.set(key, entry.value);
			}
		}
	}
	return entries.flatMap((entry): NationCandidate[] => {
		if (!entry.steamId) {
			return [];
		}
		const score =
			rule === "points"
				? positiveWhole(entry.points)
				: nationScore(rule, entry.value, records.get(entry.group ?? "") ?? 0);
		return [
			{
				country: entry.country ?? null,
				displayName: entry.displayName,
				score,
				steamId: entry.steamId,
				unit: entry.unit,
				value: entry.value,
			},
		];
	});
}

/**
 * Countries ranked by the sum of their best mercs' scores, so headcount
 * alone never wins. A merc counts once (their best score); mercs with no
 * country, a hidden one or no score are left out; a country needs
 * `NATION_MIN_MERCS` mercs. Ties go to more mercs, then the code.
 */
export function rankNations(
	candidates: readonly NationCandidate[],
	options: { minMercs?: number; topMercs?: number } = {}
): NationRow[] {
	const minMercs = options.minMercs ?? NATION_MIN_MERCS;
	const topMercs = options.topMercs ?? NATION_TOP_MERCS;
	const best = new Map<string, NationCandidate>();
	for (const candidate of candidates) {
		if (!isCountryCode(candidate.country) || !(candidate.score > 0)) {
			continue;
		}
		const held = best.get(candidate.steamId);
		if (!held || candidate.score > held.score) {
			best.set(candidate.steamId, candidate);
		}
	}
	const byCountry = new Map<string, NationCandidate[]>();
	for (const candidate of best.values()) {
		const code = candidate.country as string;
		const list = byCountry.get(code);
		if (list) {
			list.push(candidate);
		} else {
			byCountry.set(code, [candidate]);
		}
	}
	const rows: Omit<NationRow, "rank">[] = [];
	for (const [country, list] of byCountry) {
		if (list.length < minMercs) {
			continue;
		}
		list.sort(
			(a, b) => b.score - a.score || a.steamId.localeCompare(b.steamId)
		);
		const leader = list[0] as NationCandidate;
		rows.push({
			country,
			mercs: list.length,
			name: countryName(country),
			score: list.slice(0, topMercs).reduce((sum, merc) => sum + merc.score, 0),
			top: {
				displayName: leader.displayName,
				steamId: leader.steamId,
				unit: leader.unit,
				value: leader.value,
			},
		});
	}
	return rows
		.sort(
			(a, b) =>
				b.score - a.score ||
				b.mercs - a.mercs ||
				a.country.localeCompare(b.country)
		)
		.map((row, index) => ({ ...row, rank: index + 1 }));
}

/** Reads a Nations answer back (the site); bad rows are dropped. */
export function parseNations(value: unknown): NationsAnswer | null {
	if (typeof value !== "object" || value === null) {
		return null;
	}
	const answer = value as Record<string, unknown>;
	if (!Array.isArray(answer.nations)) {
		return null;
	}
	const rule = answer.scoreRule;
	const nations = answer.nations.flatMap((raw): NationRow[] => {
		const row =
			typeof raw === "object" && raw !== null
				? (raw as Record<string, unknown>)
				: {};
		const top =
			typeof row.top === "object" && row.top !== null
				? (row.top as Record<string, unknown>)
				: {};
		const country = countryCodeOf(row.country);
		if (
			!country ||
			typeof top.displayName !== "string" ||
			typeof top.steamId !== "string"
		) {
			return [];
		}
		return [
			{
				country,
				mercs: positiveWhole(row.mercs),
				name: countryName(country),
				rank: Math.max(1, positiveWhole(row.rank)),
				score: positiveWhole(row.score),
				top: {
					displayName: top.displayName,
					steamId: top.steamId,
					unit: typeof top.unit === "string" ? top.unit : "",
					value:
						typeof top.value === "number" && Number.isFinite(top.value)
							? Math.max(0, top.value)
							: 0,
				},
			},
		];
	});
	return {
		minMercs: positiveWhole(answer.minMercs) || NATION_MIN_MERCS,
		nations,
		scope: typeof answer.scope === "string" ? answer.scope : "",
		scoreRule: rule === "pace" || rule === "points" ? rule : "value",
		topMercs: positiveWhole(answer.topMercs) || NATION_TOP_MERCS,
	};
}
