// Made-up mercs signed in on the live site, without the live API or its
// database: the API of this checkout runs here on an empty MongoDB, and the
// test's own browser finds it under the name of the live one
// (signed-in/browser.ts). So the site is the one mercs use, every sign-in,
// party and run is real code, and nothing reaches a real account.
//
// Run by .github/workflows/signed-in.yml. The accounts come from
// tools/dev-steam-account.ts: their Steam IDs belong to nobody.

import { spawn, spawnSync } from "node:child_process";
import { createHash, randomBytes, X509Certificate } from "node:crypto";
import { mkdtempSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createServer } from "node:tls";
import { sleep } from "bun";

import { syncXp } from "../../apps/server/src/test-helpers/sync-payload";
import { throwawayKeys } from "../push-check-message";
import { NO_COUNTERS } from "../site-shots-counters.mjs";

export const SITE = "https://renown.tf";
export const API_HOST = "api.renown.tf";
export const API = `https://${API_HOST}`;

const ROOT = join(import.meta.dir, "..", "..");
const API_PORT = 8787;
export const TLS_PORT = 8443;
export const SERVER_ID = "teufort-01";
const START_TRIES = 120;
const START_PAUSE_MS = 500;

export interface Merc {
	email: string;
	name: string;
	password: string;
	steamId: string;
	userId: string;
}

/** Asks the API as a merc who is signed in somewhere, without a browser. */
export type AsMerc = (path: string, body: unknown) => Promise<unknown>;

export interface Stack {
	/** Signs a merc in away from any browser. */
	away: (merc: Merc) => Promise<AsMerc>;
	/** The fingerprint of the API's certificate, which the browser takes. */
	certificate: string;
	close: () => void;
	/** How often a browser has called this run's API so far. */
	calls: () => number;
	/** The game server's report of its running match, as the plugin sends it.
	 *  Answers with the status: an old report is refused. */
	live: (report: object) => Promise<number>;
	/** Makes a made-up account with a Steam ID nobody has. */
	merc: (number: number, name: string) => Merc;
	/** The game server's report that it is up, as the plugin sends it. A full
	 *  one, until the fields say otherwise: a search waits for it. */
	serverUp: (fields?: Record<string, unknown>) => Promise<void>;
	/** A game server's report of one merc, as the plugin sends it. */
	sync: (merc: Merc, fields?: Record<string, unknown>) => Promise<Response>;
}

/** The sign-in form is there and the page's code has taken it over. */
export const READY_FORM = `Object.keys(document.getElementById("password") ?? {}).some((key) => key.startsWith("__reactProps"))`;

/** What sends api.renown.tf, and only it, to this run's API, and keeps the
 * made-up mercs out of the site's visit counters. */
export function apiFlags(stack: Stack): string[] {
	return [
		`--host-resolver-rules=MAP ${API_HOST}:443 127.0.0.1:${TLS_PORT}, ${NO_COUNTERS}`,
		`--ignore-certificate-errors-spki-list=${stack.certificate}`,
	];
}

/** A certificate for the API's name, for this run and this browser only. */
function makeCertificate() {
	const folder = mkdtempSync(join(tmpdir(), "renown-signed-in-"));
	const key = join(folder, "key.pem");
	const cert = join(folder, "cert.pem");
	const made = spawnSync("openssl", [
		..."req -x509 -newkey ec -pkeyopt ec_paramgen_curve:prime256v1 -nodes".split(
			" "
		),
		...["-days", "2", "-subj", `/CN=${API_HOST}`],
		...["-addext", `subjectAltName=DNS:${API_HOST}`],
		...["-keyout", key, "-out", cert],
	]);
	if (made.status !== 0) {
		throw new Error(`openssl: ${made.stderr}`);
	}
	const text = readFileSync(cert, "utf8");
	const publicKey = new X509Certificate(text).publicKey.export({
		format: "der",
		type: "spki",
	});
	return {
		cert: text,
		fingerprint: createHash("sha256").update(publicKey).digest("base64"),
		key: readFileSync(key, "utf8"),
	};
}

export async function startStack(): Promise<Stack> {
	const database = process.env.DATABASE_URL ?? "";
	const secret = randomBytes(32).toString("hex");
	const syncToken = randomBytes(32).toString("hex");
	const keys = throwawayKeys();
	const { cert, fingerprint, key } = makeCertificate();

	// A clean environment: none of the runner's own values reach the API.
	const base = { HOME: process.env.HOME, PATH: process.env.PATH };
	// With Node, as `bun run dev` does: Bun would serve the file's app a second
	// time by itself, on the same port.
	const api = spawn("node", ["--import", "tsx", "src/index.ts"], {
		cwd: join(ROOT, "apps", "server"),
		env: {
			...base,
			BETTER_AUTH_SECRET: secret,
			BETTER_AUTH_URL: API,
			CORS_ORIGIN: SITE,
			DATABASE_URL: database,
			POLAR_ACCESS_TOKEN: "none",
			POLAR_SUCCESS_URL: SITE,
			PORT: String(API_PORT),
			RENOWN_PLAY: "open",
			RENOWN_SYNC_SERVER_ID: SERVER_ID,
			RENOWN_SYNC_TOKEN: syncToken,
			RENOWN_WEB_URL: SITE,
			VAPID_PRIVATE_KEY: keys.privateKey,
			VAPID_PUBLIC_KEY: keys.publicKey,
			VAPID_SUBJECT: SITE,
			WEB_PUSH_ENABLED: "true",
		},
		stdio: ["ignore", "inherit", "inherit"],
	});
	process.once("exit", () => api.kill("SIGKILL"));

	// HTTPS in front of it: bytes in, bytes out, so streams stay streams.
	let calls = 0;
	const front = createServer({ cert, key }, (socket) => {
		calls += 1;
		const inner = connect(API_PORT, "127.0.0.1");
		socket.on("error", () => inner.destroy());
		inner.on("error", () => socket.destroy());
		socket.pipe(inner).pipe(socket);
	});
	front.listen(TLS_PORT, "127.0.0.1");

	let up = false;
	for (let i = 0; i < START_TRIES && !up; i += 1) {
		// biome-ignore lint/performance/noAwaitInLoops: polls until it is up.
		await sleep(START_PAUSE_MS);
		up = await fetch(`http://127.0.0.1:${API_PORT}/health`).then(
			({ ok }) => ok,
			() => false
		);
	}
	if (!up) {
		throw new Error("The API did not start");
	}

	const sequences = new Map<string, number>();
	let reports = 0;
	const post = async (
		path: string,
		body: unknown,
		cookie = "",
		more: Record<string, string> = {}
	) => {
		const response = await fetch(`http://127.0.0.1:${API_PORT}${path}`, {
			body: JSON.stringify(body),
			headers: {
				"content-type": "application/json",
				cookie,
				origin: SITE,
				...more,
			},
			method: "POST",
		});
		if (!response.ok) {
			throw new Error(`${path}: ${response.status} ${await response.text()}`);
		}
		return response;
	};
	return {
		async away({ email, password }) {
			const { headers } = await post("/api/auth/sign-in/email", {
				email,
				password,
			});
			const cookie = headers
				.getSetCookie()
				.map((line) => line.split(";")[0])
				.join("; ");
			return async (path, body) => (await post(path, body, cookie)).json();
		},
		calls: () => calls,
		certificate: fingerprint,
		close() {
			front.close();
			api.kill("SIGTERM");
		},
		async live(report) {
			const { status } = await fetch(
				`http://127.0.0.1:${API_PORT}/api/renown/server-live`,
				{
					body: JSON.stringify({ serverId: SERVER_ID, ...report }),
					headers: {
						authorization: `Bearer ${syncToken}`,
						"content-type": "application/json",
					},
					method: "POST",
				}
			);
			return status;
		},
		merc(number, name) {
			const email = `merc-${number}@example.com`;
			const password = randomBytes(12).toString("hex");
			const made = spawnSync(
				"bun",
				["tools/dev-steam-account.ts", email, password, String(number), name],
				{
					cwd: ROOT,
					encoding: "utf8",
					env: {
						...base,
						BETTER_AUTH_SECRET: secret,
						DATABASE_URL: database,
						RENOWN_DEV_STEAM: "1",
					},
				}
			);
			if (made.status !== 0) {
				throw new Error(`No account for ${name}: ${made.stderr}`);
			}
			const { steamId, userId } = JSON.parse(made.stdout) as Merc;
			return { email, name, password, steamId, userId };
		},
		async serverUp(fields = {}) {
			reports += 1;
			await post(
				"/api/renown/server-heartbeat",
				{
					connectAddress: "203.0.113.5:27015",
					label: "Example Missions",
					map: "mvm_decoy",
					maxPlayers: 6,
					missionId: "",
					mode: "rift",
					players: 6,
					playlistId: "missions",
					sequence: reports,
					serverId: SERVER_ID,
					status: "live",
					syncedAt: new Date().toISOString(),
					...fields,
				},
				"",
				{ authorization: `Bearer ${syncToken}` }
			);
		},
		async sync(merc, fields = {}) {
			const sequence = (sequences.get(merc.steamId) ?? 0) + 1;
			sequences.set(merc.steamId, sequence);
			return await fetch(
				`http://127.0.0.1:${API_PORT}/api/renown/server-sync`,
				{
					body: JSON.stringify({
						contracts: [],
						map: "mvm_decoy",
						mode: "rift",
						sequence,
						serverId: SERVER_ID,
						stats: {},
						steamId: merc.steamId,
						syncedAt: new Date().toISOString(),
						xp: syncXp(0),
						...fields,
					}),
					headers: {
						authorization: `Bearer ${syncToken}`,
						"content-type": "application/json",
					},
					method: "POST",
				}
			);
		},
	};
}
