// The places a Renown game server can run. Servers start on Alchemy, which
// rents Hetzner machines, so a server's location is one of Hetzner's data
// centres. The site measures the player's ping to each one live (see
// apps/web use-region-ping.ts).
//
// Hetzner's own test pages refuse browsers (they ask for a TLS renegotiation
// that Chrome will not do), so each location is pinged through the AWS
// health page in the same metro: Ashburn is us-east-1 itself, Frankfurt is
// about 200 km from Falkenstein and Nuremberg, Stockholm sits across the
// Baltic from Helsinki, Oregon's us-west-2 a few ms from Hillsboro.

/** An Alchemy location id: one Hetzner data centre. */
export const SERVER_LOCATION_IDS = [
	"fsn1",
	"nbg1",
	"hel1",
	"ash",
	"hil",
	"sin",
] as const;

export type ServerLocationId = (typeof SERVER_LOCATION_IDS)[number];

export interface ServerLocation {
	/** The AWS region in the same metro, used for the ping. */
	awsRegion: string;
	city: string;
	id: ServerLocationId;
	regionId: ServerRegionId;
}

export const SERVER_LOCATIONS: Readonly<
	Record<ServerLocationId, ServerLocation>
> = {
	ash: {
		awsRegion: "us-east-1",
		city: "Ashburn",
		id: "ash",
		regionId: "us-east",
	},
	fsn1: {
		awsRegion: "eu-central-1",
		city: "Falkenstein",
		id: "fsn1",
		regionId: "eu-central",
	},
	hel1: {
		awsRegion: "eu-north-1",
		city: "Helsinki",
		id: "hel1",
		regionId: "eu-central",
	},
	hil: {
		awsRegion: "us-west-2",
		city: "Hillsboro",
		id: "hil",
		regionId: "us-west",
	},
	nbg1: {
		awsRegion: "eu-central-1",
		city: "Nuremberg",
		id: "nbg1",
		regionId: "eu-central",
	},
	sin: {
		awsRegion: "ap-southeast-1",
		city: "Singapore",
		id: "sin",
		regionId: "ap-southeast",
	},
};

/** A matchmaking region: Alchemy's network zones. */
export type ServerRegionId =
	| "eu-central"
	| "us-east"
	| "us-west"
	| "ap-southeast";

export interface ServerRegion {
	id: ServerRegionId;
	label: string;
	/** The data centre the site pings for the whole region. */
	probe: ServerLocationId;
}

/** In the order the site lists them. */
export const SERVER_REGIONS: readonly ServerRegion[] = [
	{ id: "eu-central", label: "Europe", probe: "nbg1" },
	{ id: "us-east", label: "US East", probe: "ash" },
	{ id: "us-west", label: "US West", probe: "hil" },
	{ id: "ap-southeast", label: "Asia", probe: "sin" },
];

export function isServerLocationId(value: unknown): value is ServerLocationId {
	return (
		typeof value === "string" &&
		(SERVER_LOCATION_IDS as readonly string[]).includes(value)
	);
}

/** A tiny page that answers "healthy" from the data centre's metro. It
 * allows any origin, so the browser can time it. */
export function locationProbeUrl(id: ServerLocationId): string {
	return `https://dynamodb.${SERVER_LOCATIONS[id].awsRegion}.amazonaws.com/ping`;
}

/**
 * How a ping feels in a Mann vs. Machine match, as four signal bars.
 * Robots are forgiving, so the cut-offs are kinder than in a shooter duel.
 */
export type PingGrade = "great" | "good" | "playable" | "rough";

export function pingGrade(ms: number): PingGrade {
	if (ms <= 60) {
		return "great";
	}
	if (ms <= 110) {
		return "good";
	}
	if (ms <= 170) {
		return "playable";
	}
	return "rough";
}

export const PING_GRADE_LABELS: Readonly<Record<PingGrade, string>> = {
	good: "Good",
	great: "Great",
	playable: "Playable",
	rough: "Rough",
};

export const PING_GRADE_BARS: Readonly<Record<PingGrade, number>> = {
	good: 3,
	great: 4,
	playable: 2,
	rough: 1,
};

/** Every matchmaking region id, in the order the site lists them. */
export const SERVER_REGION_IDS: readonly ServerRegionId[] = SERVER_REGIONS.map(
	(region) => region.id
);

export function isServerRegionId(value: unknown): value is ServerRegionId {
	return (
		typeof value === "string" &&
		(SERVER_REGION_IDS as readonly string[]).includes(value)
	);
}

/** The matchmaking region of an Alchemy location id, or null. */
export function locationRegion(location: unknown): ServerRegionId | null {
	return isServerLocationId(location)
		? SERVER_LOCATIONS[location].regionId
		: null;
}

/**
 * A player's latest ping to each region in ms, as the browser measured it.
 * Null or missing: that region did not answer or was not measured.
 */
export type RegionPingMap = Readonly<
	Partial<Record<ServerRegionId, number | null>>
>;

/** A reported ping is a whole number of ms in this range. Each player's own
 * limit on it lives in matchmaking-settings.ts. */
export const PING_REPORT_MIN_MS = 1;
export const PING_REPORT_MAX_MS = 2000;
/** The site sends its pings this often while in a party or the queue. */
export const PING_REPORT_EVERY_MS = 30_000;
/** The API takes one ping report per player this often at most. */
export const PING_REPORT_GAP_MS = 10_000;

/**
 * A measured ping as the site sends it: whole ms, raised to
 * PING_REPORT_MIN_MS and lowered to PING_REPORT_MAX_MS (a region slower
 * than that is far over any ping limit, PING_LIMIT_MAX 350, either way).
 * Null for no measurement or a number that is not finite.
 */
export function reportedPing(ms: number | null | undefined): number | null {
	if (typeof ms !== "number" || !Number.isFinite(ms)) {
		return null;
	}
	return Math.min(
		PING_REPORT_MAX_MS,
		Math.max(PING_REPORT_MIN_MS, Math.round(ms))
	);
}

/**
 * A ping the API was sent, as it keeps it: rounded to whole ms, and null
 * (unknown, as for a region that did not answer) when it is out of range,
 * so one odd reading never refuses the whole request.
 */
export function receivedPing(value: number | null): number | null {
	return value === null ? null : cleanPing(Math.round(value));
}

/** A reported ping, or null when it is not a whole ms in range. */
export function cleanPing(value: unknown): number | null {
	return typeof value === "number" &&
		Number.isInteger(value) &&
		value >= PING_REPORT_MIN_MS &&
		value <= PING_REPORT_MAX_MS
		? value
		: null;
}

/** A ping report with unknown regions and bad numbers left out. */
export function cleanRegionPings(value: unknown): RegionPingMap | null {
	if (typeof value !== "object" || value === null || Array.isArray(value)) {
		return null;
	}
	const record = value as Record<string, unknown>;
	const pings: Partial<Record<ServerRegionId, number | null>> = {};
	for (const id of SERVER_REGION_IDS) {
		if (id in record) {
			pings[id] = cleanPing(record[id]);
		}
	}
	return pings;
}

/**
 * The worst (highest) ping of several players to one region: a server is as
 * good as it is for the slowest of a party. Null when nobody measured it.
 */
export function worstPing(
	players: readonly (RegionPingMap | null | undefined)[],
	region: ServerRegionId
): number | null {
	let worst: number | null = null;
	for (const pings of players) {
		const ms = cleanPing(pings?.[region]);
		if (ms !== null && (worst === null || ms > worst)) {
			worst = ms;
		}
	}
	return worst;
}
