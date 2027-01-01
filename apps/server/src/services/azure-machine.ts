import { isFresh } from "../lib/fresh";

// The three calls Renown makes about its one Azure machine: read its state,
// start it, deallocate it. Each is the call Microsoft documents for virtual
// machines, with a token from the client credentials flow. The identity needs
// just these actions, on this one machine:
//
//   Microsoft.Compute/virtualMachines/read
//   Microsoft.Compute/virtualMachines/instanceView/read
//   Microsoft.Compute/virtualMachines/start/action
//   Microsoft.Compute/virtualMachines/deallocate/action
//
// Deallocate, never power off: a machine that is only stopped is still billed.

const LOGIN = "https://login.microsoftonline.com";
const MANAGEMENT = "https://management.azure.com";
const API_VERSION = "2025-04-01";

/** A slow answer must not hold the queue. */
const CALL_TIMEOUT_MS = 5000;
/** A token is renewed this long before it ends. */
const TOKEN_SPARE_MS = 300_000;

const POWER_STATES = [
	"deallocated",
	"deallocating",
	"running",
	"starting",
	"stopped",
	"stopping",
] as const;

/** What the machine does. `unknown`: Azure did not say. */
export type AzurePower = (typeof POWER_STATES)[number] | "unknown";

// Two tags on the machine let the scripts that look after it say something
// the game server's reports cannot.

/** Set to `stopped` by the cost guard: nobody may start the machine. */
const GUARD_TAG = "ryu-guard-state";
/** An ISO time: work on the machine, such as an update, runs until then. */
const HOLD_TAG = "renown-hold-until";

export type AzureState = {
	/** True while the cost guard keeps the machine down. */
	guarded: boolean;
	/** The machine must stay up until then. 0 without a usable time. */
	heldUntil: number;
	power: AzurePower;
};

/** The part of the machine the fleet uses. */
export type AzureClient = {
	deallocate(now: number): Promise<void>;
	read(now: number): Promise<AzureState>;
	start(now: number): Promise<void>;
};

export type AzureSettings = {
	clientId: string;
	clientSecret: string;
	tenantId: string;
	/** The machine's resource id: `/subscriptions/.../virtualMachines/...`. */
	vm: string;
};

/**
 * Azure said no, or the call was never sent: nothing was started or stopped.
 * Any other error leaves that open.
 */
export class AzureRefusal extends Error {
	constructor(message: string) {
		super(message);
		this.name = "AzureRefusal";
	}
}

const ERROR_CODE = /^\w{1,64}$/;

/** The code of an Azure error. Its text may name the machine, so not that. */
async function errorCode(response: Response): Promise<string> {
	const body = (await response.json().catch(() => null)) as {
		error?: string | { code?: unknown };
	} | null;
	const error = body?.error;
	const code = typeof error === "string" ? error : error?.code;
	return typeof code === "string" && ERROR_CODE.test(code) ? code : "no code";
}

export class AzureMachine implements AzureClient {
	readonly #settings: AzureSettings;
	#token: { at: number; ttlMs: number; value: string } | null = null;

	constructor(settings: AzureSettings) {
		this.#settings = settings;
	}

	async read(now: number): Promise<AzureState> {
		const response = await this.#call("GET", "", now, "$expand=instanceView&");
		const { properties, tags } = (await response.json()) as {
			properties?: {
				instanceView?: { statuses?: readonly { code?: string }[] };
			};
			tags?: Record<string, string>;
		};
		const codes = properties?.instanceView?.statuses?.map(({ code }) => code);
		return {
			guarded: tags?.[GUARD_TAG] === "stopped",
			heldUntil: Date.parse(tags?.[HOLD_TAG] ?? "") || 0,
			power:
				POWER_STATES.find((known) => codes?.includes(`PowerState/${known}`)) ??
				"unknown",
		};
	}

	async start(now: number): Promise<void> {
		await this.#call("POST", "/start", now);
	}

	async deallocate(now: number): Promise<void> {
		await this.#call("POST", "/deallocate", now);
	}

	async #call(
		method: "GET" | "POST",
		what: "" | "/deallocate" | "/start",
		now: number,
		query = ""
	): Promise<Response> {
		const token = await this.#bearer(now);
		const response = await fetch(
			`${MANAGEMENT}${this.#settings.vm}${what}?${query}api-version=${API_VERSION}`,
			{
				headers: { authorization: `Bearer ${token}` },
				method,
				signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
			}
		);
		if (response.ok) {
			return response;
		}
		const message = `Azure answered ${response.status} (${await errorCode(response)}) to ${what.slice(1) || "read"}`;
		if (response.status === 401) {
			this.#token = null;
		}
		// A server error may have come after the change took effect.
		throw response.status >= 500
			? new Error(message)
			: new AzureRefusal(message);
	}

	/** The access token, asked for again shortly before it ends. */
	async #bearer(now: number): Promise<string> {
		const held = this.#token;
		if (held && isFresh(held.at, now, held.ttlMs)) {
			return held.value;
		}
		const { clientId, clientSecret, tenantId } = this.#settings;
		const response = await fetch(`${LOGIN}/${tenantId}/oauth2/v2.0/token`, {
			body: new URLSearchParams({
				client_id: clientId,
				client_secret: clientSecret,
				grant_type: "client_credentials",
				scope: `${MANAGEMENT}/.default`,
			}),
			method: "POST",
			signal: AbortSignal.timeout(CALL_TIMEOUT_MS),
		}).catch((cause: unknown) => {
			throw new AzureRefusal(
				`Azure's sign-in did not answer (${cause instanceof Error ? cause.name : "error"})`
			);
		});
		if (!response.ok) {
			throw new AzureRefusal(
				`Azure's sign-in answered ${response.status} (${await errorCode(response)})`
			);
		}
		const answer = (await response.json().catch(() => null)) as {
			access_token?: unknown;
			expires_in?: unknown;
		} | null;
		const value = answer?.access_token;
		if (typeof value !== "string" || value === "") {
			throw new AzureRefusal("Azure's sign-in gave no token");
		}
		this.#token = {
			at: now,
			ttlMs: Number(answer?.expires_in ?? 0) * 1000 - TOKEN_SPARE_MS,
			value,
		};
		return value;
	}
}
