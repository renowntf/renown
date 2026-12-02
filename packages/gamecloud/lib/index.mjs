import { a as DEFAULT_BASE_URL, c as ApiError, d as TimeoutError, f as WebhookVerificationError, i as BASE_URL_ENV, l as ConnectionError, n as LiveConnection, o as HttpClient, p as isApiError, r as API_KEY_ENV, s as VERSION, t as GameCloud, u as GameCloudError } from "./client-DVj3f-Yk.mjs";
// src/autoscale.ts
const AUTOSCALE_DEFAULTS = {
	applyWhen: "empty",
	cooldownMs: 18e5,
	downAfterMs: 36e5,
	scaleDownAt: .35,
	scaleUpAt: .85,
	upAfterMs: 6e5
};
/** Memory in use, or player slots in use, whichever is higher. */
function defaultLoad(stats) {
	const memory = stats.memoryLimitBytes > 0 ? stats.memoryBytes / stats.memoryLimitBytes : 0;
	const players = stats.players && stats.players.max > 0 ? stats.players.online / stats.players.max : 0;
	return Math.min(1, Math.max(memory, players));
}
/** How long the newest samples have all satisfied `test`, in milliseconds. */
function trailingRunMs(samples, now, test) {
	let start = null;
	for (let i = samples.length - 1; i >= 0; i -= 1) {
		const sample = samples[i];
		if (!(sample && test(sample))) break;
		start = sample.at;
	}
	return start === null ? 0 : now - start;
}
/**
* Decide whether to change the plan. Pure: the same input always gives the
* same decision, so a policy can be tested without a server.
*/
function decideScale(input) {
	const policy = {
		...AUTOSCALE_DEFAULTS,
		...input.policy
	};
	const { now, samples } = input;
	const index = policy.plans.indexOf(input.currentPlan);
	if (index === -1) return {
		action: "none",
		reason: `plan ${input.currentPlan} is not in the policy's plans`
	};
	const latest = samples.at(-1);
	if (!latest) return {
		action: "none",
		reason: "no samples yet"
	};
	const highFor = trailingRunMs(samples, now, (sample) => sample.load >= policy.scaleUpAt);
	const lowFor = trailingRunMs(samples, now, (sample) => sample.load <= policy.scaleDownAt);
	let action;
	let target;
	let reason;
	if (highFor >= policy.upAfterMs) {
		action = "up";
		target = policy.plans[index + 1];
		reason = `load at or above ${policy.scaleUpAt} for ${Math.round(highFor / 6e4)} min`;
	} else if (lowFor >= policy.downAfterMs) {
		action = "down";
		target = policy.plans[index - 1];
		reason = `load at or below ${policy.scaleDownAt} for ${Math.round(lowFor / 6e4)} min`;
	} else return {
		action: "none",
		reason: "load is within the thresholds"
	};
	if (!target) return {
		action: "none",
		reason: `${reason}, but ${input.currentPlan} is already the ${action === "up" ? "largest" : "smallest"} plan`
	};
	if (typeof input.lastChangeAt === "number" && now - input.lastChangeAt < policy.cooldownMs) return {
		action: "wait",
		reason: `${reason}; cooling down`,
		target
	};
	if (policy.applyWhen === "empty" && latest.playersOnline !== 0) return {
		action: "wait",
		reason: latest.playersOnline === null ? `${reason}; the game reports no player count` : `${reason}; ${latest.playersOnline} players online`,
		target
	};
	return {
		action,
		reason,
		target
	};
}
const SAMPLE_INTERVAL_MS = 6e4;
/**
* Samples one server and applies an {@link AutoscalePolicy} to it.
*
* ```ts
* const scaler = new Autoscaler(client, serverId, {
*   plans: ["spark", "ember", "blaze"],
* });
* await scaler.run(AbortSignal.timeout(24 * 60 * 60_000));
* ```
*
* The key needs `console.read` to read stats and must be an owner key with
* `billing` to change the plan.
*/
var Autoscaler = class {
	#client;
	#lastChangeAt = null;
	#options;
	#policy;
	#samples = [];
	#serverId;
	constructor(client, serverId, policy, options = {}) {
		if (policy.plans.length < 2) throw new RangeError("An autoscale policy needs at least two plans");
		this.#client = client;
		this.#serverId = serverId;
		this.#policy = policy;
		this.#options = options;
	}
	/** Take one sample, decide, and apply the decision. */
	async tick() {
		const now = (this.#options.now ?? Date.now)();
		const server = await this.#client.servers.get(this.#serverId);
		const decision = await this.#decide(server, now);
		if ((decision.action === "up" || decision.action === "down") && !this.#options.dryRun) {
			this.#lastChangeAt = now;
			this.#samples = [];
			await this.#client.servers.changePlan(this.#serverId, decision.target);
		}
		this.#options.onDecision?.(decision, server);
		return decision;
	}
	/** Sample every `intervalMs` until `signal` aborts. */
	async run(signal) {
		const interval = this.#options.intervalMs ?? SAMPLE_INTERVAL_MS;
		while (!signal?.aborted) {
			try {
				await this.tick();
			} catch (error) {
				this.#options.onError?.(error);
			}
			await new Promise((resolve) => {
				const timer = setTimeout(resolve, interval);
				signal?.addEventListener("abort", () => {
					clearTimeout(timer);
					resolve();
				}, { once: true });
			});
		}
	}
	async #decide(server, now) {
		if (server.status !== "active") {
			this.#samples = [];
			return {
				action: "none",
				reason: `server is ${server.status}`
			};
		}
		if (server.pendingPlanId) {
			this.#samples = [];
			return {
				action: "none",
				reason: `a change to ${server.pendingPlanId} is in progress`
			};
		}
		const { stats } = await this.#client.servers.stats(this.#serverId);
		if (!stats) return {
			action: "none",
			reason: "no stats yet"
		};
		const load = (this.#policy.load ?? defaultLoad)(stats);
		this.#samples.push({
			at: now,
			load,
			playersOnline: stats.players?.online ?? null
		});
		const policy = {
			...AUTOSCALE_DEFAULTS,
			...this.#policy
		};
		const keepFrom = now - Math.max(policy.upAfterMs, policy.downAfterMs) * 2;
		this.#samples = this.#samples.filter((sample) => sample.at >= keepFrom);
		return decideScale({
			currentPlan: server.planId,
			lastChangeAt: this.#lastChangeAt,
			now,
			policy: this.#policy,
			samples: this.#samples
		});
	}
};
// src/webhooks.ts
/** `t=<unix seconds>,v1=<hex HMAC-SHA256 of "<t>.<raw body>">`. */
const SIGNATURE_HEADER = "X-Alchemy-Signature";
/** The event name of a delivery, for example `server.crashed`. */
const EVENT_HEADER = "X-Alchemy-Event";
/** The delivery id. It is the same on a retry: use it to drop duplicates. */
const DELIVERY_HEADER = "X-Alchemy-Delivery";
/** Deliveries signed longer ago than this are refused (replay protection). */
const SIGNATURE_TOLERANCE_SECONDS = 300;
const HEX_SIGNATURE = /^[a-f0-9]{64}$/;
const UNIX_SECONDS = /^\d{1,12}$/;
const encoder = new TextEncoder();
function parseHeader(header) {
	let timestamp = null;
	const signatures = [];
	for (const part of header.split(",")) {
		const separator = part.indexOf("=");
		if (separator <= 0) return null;
		const key = part.slice(0, separator).trim();
		const value = part.slice(separator + 1).trim();
		if (key === "t") {
			if (!UNIX_SECONDS.test(value)) return null;
			timestamp = Number(value);
		} else if (key === "v1" && HEX_SIGNATURE.test(value)) signatures.push(value);
	}
	return timestamp !== null && signatures.length > 0 ? {
		signatures,
		timestamp
	} : null;
}
function fromHex(hex) {
	const bytes = new Uint8Array(hex.length / 2);
	for (let i = 0; i < bytes.length; i += 1) bytes[i] = Number.parseInt(hex.slice(i * 2, i * 2 + 2), 16);
	return bytes;
}
/**
* Check the signature of a webhook delivery and return its payload.
* Throws a {@link WebhookVerificationError} when the signature is missing,
* older than the tolerance, or does not match. The comparison runs in
* constant time (WebCrypto `verify`).
*
* ```ts
* const event = await verifyWebhook({
*   body: await request.text(),
*   header: request.headers,
*   secret: process.env.ALCHEMY_WEBHOOK_SECRET,
* });
* ```
*/
async function verifyWebhook(input) {
	if (!input.secret) throw new WebhookVerificationError("No signing secret was given");
	const header = typeof input.header === "string" ? input.header : input.header?.get(SIGNATURE_HEADER);
	const parsed = header ? parseHeader(header) : null;
	if (!parsed) throw new WebhookVerificationError(`Missing or malformed ${SIGNATURE_HEADER} header`);
	const now = input.nowSeconds ?? Math.floor(Date.now() / 1e3);
	const tolerance = input.toleranceSeconds ?? 300;
	if (Math.abs(now - parsed.timestamp) > tolerance) throw new WebhookVerificationError("The signature timestamp is too old");
	const key = await crypto.subtle.importKey("raw", encoder.encode(input.secret), {
		hash: "SHA-256",
		name: "HMAC"
	}, false, ["verify"]);
	const data = encoder.encode(`${parsed.timestamp}.${input.body}`);
	if (!(await Promise.all(parsed.signatures.map((signature) => crypto.subtle.verify("HMAC", key, fromHex(signature), data)))).includes(true)) throw new WebhookVerificationError("The signature does not match");
	try {
		return JSON.parse(input.body);
	} catch {
		throw new WebhookVerificationError("The body is not valid JSON");
	}
}
export { API_KEY_ENV, AUTOSCALE_DEFAULTS, ApiError, Autoscaler, BASE_URL_ENV, ConnectionError, DEFAULT_BASE_URL, DELIVERY_HEADER, EVENT_HEADER, GameCloud, GameCloudError, HttpClient, LiveConnection, SIGNATURE_HEADER, SIGNATURE_TOLERANCE_SECONDS, TimeoutError, VERSION, WebhookVerificationError, decideScale, defaultLoad, isApiError, verifyWebhook };
