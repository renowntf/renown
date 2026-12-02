// src/errors.ts
/** Base class of every error this SDK throws. */
var GameCloudError = class extends Error {
	name = "GameCloudError";
};
/**
* The API answered with a non-2xx status. `code` is the machine-readable
* error code of the API (`not_found`, `rate_limited`, `agent_offline`, ...).
*/
var ApiError = class extends GameCloudError {
	name = "ApiError";
	code;
	/** Extra data of some errors, such as `checkoutUrl` on `checkout_required`. */
	details;
	method;
	/** The path template of the request, for example `/api/servers/{id}`. */
	path;
	/** Seconds the API asked to wait (`Retry-After`), on `rate_limited`. */
	retryAfterSeconds;
	status;
	constructor(input) {
		super(`${input.message} (${input.status} ${input.code})`);
		this.code = input.code;
		this.details = input.details;
		this.method = input.method;
		this.path = input.path;
		this.retryAfterSeconds = input.retryAfterSeconds ?? null;
		this.status = input.status;
	}
	/** True when the server is asleep, still starting or unreachable. */
	get agentOffline() {
		return this.code === "agent_offline";
	}
};
/** The request never got an answer: DNS, TLS, a dropped connection. */
var ConnectionError = class extends GameCloudError {
	name = "ConnectionError";
};
/** A request, or a `waitFor`, ran longer than its time limit. */
var TimeoutError = class extends GameCloudError {
	name = "TimeoutError";
};
/** A webhook delivery whose signature is missing, stale or wrong. */
var WebhookVerificationError = class extends GameCloudError {
	name = "WebhookVerificationError";
};
/** Whether `error` is an {@link ApiError}, optionally with one of `codes`. */
function isApiError(error, ...codes) {
	return error instanceof ApiError && (codes.length === 0 || codes.includes(error.code));
}
// src/version.ts
/** Version of this SDK; a test keeps it equal to `package.json`. */
const VERSION = "0.1.0";
// src/http.ts
/** API host used when neither `baseUrl` nor `AGC_API_URL` is set. */
const DEFAULT_BASE_URL = "https://alchemy-api.titan.tf";
const API_KEY_ENV = "AGC_KEY";
const BASE_URL_ENV = "AGC_API_URL";
const DEFAULT_TIMEOUT_MS = 3e4;
const DEFAULT_MAX_RETRIES = 2;
/** A longer `Retry-After` than this is returned to the caller, not slept. */
const MAX_RETRY_AFTER_SECONDS = 30;
const BACKOFF_BASE_MS = 250;
const LOCAL_HOSTS = /* @__PURE__ */ new Set([
	"localhost",
	"127.0.0.1",
	"[::1]"
]);
/** 5xx codes that describe the server's state: a retry cannot fix them. */
const NOT_TRANSIENT = /* @__PURE__ */ new Set(["agent_offline", "billing_not_configured"]);
const TRANSIENT_STATUS = /* @__PURE__ */ new Set([
	502,
	503,
	504
]);
const TRAILING_SLASHES = /\/+$/;
const PATH_PARAM = /\{(\w+)\}/g;
function env(name) {
	const value = globalThis.process?.env?.[name];
	return value === "" ? void 0 : value;
}
function resolveBaseUrl(options) {
	const raw = options.baseUrl ?? env("AGC_API_URL") ?? "https://alchemy-api.titan.tf";
	let url;
	try {
		url = new URL(raw);
	} catch {
		throw new GameCloudError(`baseUrl is not a valid URL: ${raw}`);
	}
	const insecure = url.protocol === "http:" && !LOCAL_HOSTS.has(url.hostname);
	if (url.protocol !== "https:" && url.protocol !== "http:" || insecure && !options.allowInsecureHttp) throw new GameCloudError(`baseUrl must use https (got ${url.protocol}//${url.host}); an API key must not travel unencrypted`);
	return url.origin + url.pathname.replace(TRAILING_SLASHES, "");
}
function sleep(ms, signal) {
	return new Promise((resolve, reject) => {
		if (signal?.aborted) {
			reject(signal.reason);
			return;
		}
		const timer = setTimeout(() => {
			signal?.removeEventListener("abort", onAbort);
			resolve();
		}, ms);
		function onAbort() {
			clearTimeout(timer);
			reject(signal?.reason);
		}
		signal?.addEventListener("abort", onAbort, { once: true });
	});
}
function retryAfterSeconds(response) {
	const header = response.headers.get("retry-after");
	if (!header) return null;
	const seconds = Number(header);
	if (Number.isFinite(seconds)) return Math.max(0, seconds);
	const date = Date.parse(header);
	return Number.isNaN(date) ? null : Math.max(0, (date - Date.now()) / 1e3);
}
async function toApiError(response, method, path) {
	let code = "http_error";
	let message = `Request failed with status ${response.status}`;
	let details;
	try {
		const error = (await response.json()).error ?? {};
		if (typeof error.code === "string") ({code} = error);
		if (typeof error.message === "string") ({message} = error);
		({details} = error);
	} catch {}
	return new ApiError({
		code,
		details,
		message,
		method,
		path,
		retryAfterSeconds: retryAfterSeconds(response),
		status: response.status
	});
}
/** The transport: URL building, auth, time limits, retries and errors. */
var HttpClient = class {
	baseUrl;
	#apiKey;
	#fetch;
	#maxRetries;
	#timeoutMs;
	#userAgent;
	constructor(options = {}) {
		this.baseUrl = resolveBaseUrl(options);
		this.#apiKey = options.apiKey ?? env("AGC_KEY");
		this.#fetch = options.fetch ?? globalThis.fetch.bind(globalThis);
		this.#maxRetries = options.maxRetries ?? DEFAULT_MAX_RETRIES;
		this.#timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS;
		this.#userAgent = [`gamecloud-sdk/${VERSION}`, options.userAgent].filter(Boolean).join(" ");
	}
	/** Whether requests carry an API key (public routes work without one). */
	get authenticated() {
		return this.#apiKey !== void 0;
	}
	/** What `JSON.stringify` and loggers see: never the key. */
	toJSON() {
		return {
			authenticated: this.authenticated,
			baseUrl: this.baseUrl
		};
	}
	/**
	* Call any route of the API by its method and path template. Parameters,
	* query, body and the answer are typed from the API contract.
	*
	* ```ts
	* const { lines } = await client.request("get", "/api/servers/{id}/console", {
	*   params: { id },
	*   query: { lines: 50 },
	* });
	* ```
	*/
	request(method, path, ...args) {
		return this.json(method, path, args[0] ?? {});
	}
	/** {@link request} without the types, for routes newer than this SDK. */
	async json(method, path, request = {}) {
		const response = await this.send(method, path, request);
		if (response.status >= 300 || response.type === "opaqueredirect") throw new GameCloudError(`${method.toUpperCase()} ${path} was redirected; check baseUrl (${this.baseUrl})`);
		if (response.status === 204) return;
		const text = await response.text();
		if (text === "") return;
		try {
			return JSON.parse(text);
		} catch {
			throw new GameCloudError(`${method.toUpperCase()} ${path} did not answer with JSON; check baseUrl (${this.baseUrl})`);
		}
	}
	/**
	* Send a request and return the raw `Response` of a 2xx or 3xx answer.
	* `path` is always relative to `baseUrl`, so the API key never goes to
	* another host. Redirects are not followed.
	*/
	async send(method, path, request = {}) {
		const verb = method.toUpperCase();
		const url = this.url(path, request.params, request.query);
		const headers = new Headers(request.headers);
		headers.set("User-Agent", this.#userAgent);
		if (this.#apiKey !== void 0) headers.set("Authorization", `Bearer ${this.#apiKey}`);
		let body = request.rawBody;
		if (request.body !== void 0) {
			headers.set("Content-Type", "application/json");
			body = JSON.stringify(request.body);
		}
		const timeoutMs = request.timeoutMs ?? this.#timeoutMs;
		for (let attempt = 0;; attempt += 1) {
			const canRetry = attempt < this.#maxRetries;
			const outcome = await this.#attempt(url, {
				body,
				headers,
				method: verb,
				path,
				signal: request.signal,
				timeoutMs
			});
			if (outcome instanceof Response && outcome.status < 400) return outcome;
			const failure = outcome instanceof Response ? await toApiError(outcome, verb, path) : outcome;
			const wait = retryDelayMs(failure, verb, attempt);
			if (wait === null || !canRetry) throw failure;
			await sleep(wait, request.signal);
		}
	}
	/** One attempt: the answer, or the error of a request that got none. */
	async #attempt(url, input) {
		const timeout = AbortSignal.timeout(input.timeoutMs);
		try {
			return await this.#fetch(url, {
				body: input.body,
				headers: input.headers,
				method: input.method,
				redirect: "manual",
				signal: input.signal ? AbortSignal.any([input.signal, timeout]) : timeout
			});
		} catch (error) {
			if (input.signal?.aborted) throw error;
			const label = `${input.method} ${input.path}`;
			return error instanceof Error && error.name === "TimeoutError" ? new TimeoutError(`${label} timed out after ${input.timeoutMs} ms`) : new ConnectionError(`${label} failed: ${describe(error)}`, { cause: error });
		}
	}
	/** The absolute URL of a path template with its parameters filled in. */
	url(path, params = {}, query = {}) {
		if (!path.startsWith("/") || path.startsWith("//")) throw new GameCloudError(`Path must start with one "/": ${path}`);
		const filled = path.replace(PATH_PARAM, (_, name) => {
			const value = params[name];
			if (value === void 0 || value === "") throw new GameCloudError(`Missing path parameter "${name}" for ${path}`);
			return encodeURIComponent(value);
		});
		const search = new URLSearchParams();
		for (const [key, value] of Object.entries(query)) for (const item of Array.isArray(value) ? value : [value]) if (item !== void 0 && item !== null) search.append(key, String(item));
		const suffix = search.size > 0 ? `?${search}` : "";
		return this.baseUrl + filled + suffix;
	}
};
function describe(error) {
	return error instanceof Error ? error.message : String(error);
}
function backoffMs(attempt) {
	return BACKOFF_BASE_MS * 2 ** attempt * (.5 + Math.random() / 2);
}
/** How long to wait before retrying `failure`, or null to give up. */
function retryDelayMs(failure, verb, attempt) {
	if (!(failure instanceof ApiError)) return verb === "GET" ? backoffMs(attempt) : null;
	if (failure.status === 429) {
		const seconds = failure.retryAfterSeconds ?? 1;
		return seconds <= MAX_RETRY_AFTER_SECONDS ? seconds * 1e3 : null;
	}
	return TRANSIENT_STATUS.has(failure.status) && !NOT_TRANSIENT.has(failure.code) && verb === "GET" ? backoffMs(attempt) : null;
}
// src/live.ts
/** Close code the API sends when the caller's access to the server ended. */
const ACCESS_REMOVED = 4403;
const NORMAL_CLOSURE = 1e3;
const PING_INTERVAL_MS = 25e3;
const RECONNECT_MIN_MS = 1e3;
const RECONNECT_MAX_MS = 3e4;
const SOCKET_OPEN = 1;
const HTTP_SCHEME = /^http/;
/**
* The live connection of one server. Each (re)connection uses a fresh
* single-use ticket, so the API key itself is never put in a URL.
*/
var LiveConnection = class {
	/** Resolves once the connection has ended for good. */
	closed;
	#attempt = 0;
	#closedByUser = false;
	#handlers;
	#http;
	#ping;
	#resolveClosed = () => void 0;
	#retry;
	#serverId;
	#socket;
	constructor(http, serverId, handlers) {
		this.#http = http;
		this.#serverId = serverId;
		this.#handlers = handlers;
		this.closed = new Promise((resolve) => {
			this.#resolveClosed = resolve;
		});
		this.#open();
	}
	/** Whether frames can be sent right now. */
	get connected() {
		return this.#socket?.readyState === SOCKET_OPEN;
	}
	/** Send a frame. Returns false when the connection is not open. */
	send(message) {
		if (!this.connected) return false;
		this.#socket?.send(JSON.stringify(message));
		return true;
	}
	/** Run a console command (needs `console.write`). */
	command(command) {
		return this.send({
			command,
			type: "command"
		});
	}
	/** Start, stop, restart or kill the game (needs `power`). */
	power(action) {
		return this.send({
			action,
			type: "power"
		});
	}
	/** End the connection and stop reconnecting. */
	close() {
		this.#closedByUser = true;
		clearTimeout(this.#retry);
		if (this.#socket) this.#socket.close(NORMAL_CLOSURE);
		else this.#finish({
			code: NORMAL_CLOSURE,
			reason: "closed"
		});
	}
	async #open() {
		try {
			const { url } = await this.#http.request("post", "/api/ws-ticket", { body: { serverId: this.#serverId } });
			if (this.#closedByUser) {
				this.#finish({
					code: NORMAL_CLOSURE,
					reason: "closed"
				});
				return;
			}
			const socket = new (this.#handlers.WebSocket ?? globalThis.WebSocket)(this.#http.baseUrl.replace(HTTP_SCHEME, "ws") + url);
			this.#socket = socket;
			socket.addEventListener("open", () => this.#onOpen());
			socket.addEventListener("message", (event) => this.#onMessage(event.data));
			socket.addEventListener("close", (event) => this.#onClose(event));
			socket.addEventListener("error", (event) => this.#handlers.onError?.(event));
		} catch (error) {
			this.#handlers.onError?.(error);
			this.#onClose({
				code: 0,
				reason: "connect failed"
			});
		}
	}
	#onOpen() {
		this.#attempt = 0;
		this.#ping = setInterval(() => this.send({ type: "ping" }), this.#handlers.pingIntervalMs ?? PING_INTERVAL_MS);
		this.#handlers.onOpen?.();
	}
	#onMessage(data) {
		let message;
		try {
			message = JSON.parse(String(data));
		} catch {
			return;
		}
		this.#handlers.onMessage?.(message);
		const handler = this.#handlers[message.type];
		if (typeof handler === "function") handler(message);
	}
	#onClose(info) {
		clearInterval(this.#ping);
		this.#socket = void 0;
		if (this.#closedByUser || info.code === ACCESS_REMOVED || this.#handlers.reconnect === false) {
			this.#finish(info);
			return;
		}
		const delay = Math.min(RECONNECT_MAX_MS, RECONNECT_MIN_MS * 2 ** this.#attempt);
		this.#attempt += 1;
		this.#retry = setTimeout(() => this.#open(), delay * (.5 + Math.random() / 2));
	}
	#finish(info) {
		this.#handlers.onClose?.({
			code: info.code,
			reason: info.reason
		});
		this.#resolveClosed();
	}
};
// src/resources.ts
const WAIT_INTERVAL_MS = 3e3;
const WAIT_TIMEOUT_MS = 6e5;
/** Statuses a server does not leave on its own. */
const FINAL_STATUSES = ["deleted", "error"];
var Resource = class {
	http;
	constructor(http) {
		this.http = http;
	}
};
var Servers = class extends Resource {
	/** Servers you own and servers shared with you, newest first. */
	async list(options) {
		const { servers } = await this.http.request("get", "/api/servers", options);
		return servers;
	}
	get(id, options) {
		return this.http.request("get", "/api/servers/{id}", {
			...options,
			params: { id }
		});
	}
	/**
	* Create a server. Needs an owner key scoped to all servers. With billing
	* on, the answer carries a `checkoutUrl` that a person must pay before the
	* server is provisioned; it is null when the server was queued directly.
	*/
	create(body, options) {
		return this.http.request("post", "/api/servers", {
			...options,
			body
		});
	}
	/** Change the name, variables, ports, auto-sleep and other settings. */
	update(id, body, options) {
		return this.http.request("patch", "/api/servers/{id}", {
			...options,
			body,
			params: { id }
		});
	}
	/** Delete a server and its data. Needs an owner key with `delete`. */
	delete(id, options) {
		return this.http.request("delete", "/api/servers/{id}", {
			...options,
			params: { id }
		});
	}
	/** Start, stop, restart or kill the game process. */
	power(id, action, options) {
		return this.http.request("post", "/api/servers/{id}/power", {
			...options,
			body: { action },
			params: { id }
		});
	}
	start(id, options) {
		return this.power(id, "start", options);
	}
	stop(id, options) {
		return this.power(id, "stop", options);
	}
	restart(id, options) {
		return this.power(id, "restart", options);
	}
	/** Put the server to sleep: the machine is removed, the data is kept. */
	hibernate(id, options) {
		return this.http.request("post", "/api/servers/{id}/hibernate", {
			...options,
			params: { id }
		});
	}
	/** Wake a sleeping server. Follow with {@link waitFor} `"active"`. */
	wake(id, options) {
		return this.http.request("post", "/api/servers/{id}/wake", {
			...options,
			params: { id }
		});
	}
	/** Replace the machine and keep the data (also updates the agent). */
	redeploy(id, options) {
		return this.http.request("post", "/api/servers/{id}/redeploy", {
			...options,
			params: { id }
		});
	}
	reinstall(id, body = {}, options) {
		return this.http.request("post", "/api/servers/{id}/reinstall", {
			...options,
			body,
			params: { id }
		});
	}
	acceptEula(id, options) {
		return this.http.request("post", "/api/servers/{id}/eula", {
			...options,
			body: { accept: true },
			params: { id }
		});
	}
	/**
	* Move the server to another plan (more or less memory and CPU). Needs an
	* owner key with `billing`. A running server restarts on the new machine;
	* `apply` in the answer says how the change is carried out.
	*/
	changePlan(id, planId, options) {
		return this.http.request("post", "/api/servers/{id}/plan", {
			...options,
			body: { planId },
			params: { id }
		});
	}
	/** A fresh checkout link for a server that is waiting for its payment. */
	checkout(id, options) {
		return this.http.request("post", "/api/servers/{id}/checkout", {
			...options,
			params: { id }
		});
	}
	/** Run a console command, for example `say Restart in 5 minutes`. */
	command(id, command, options) {
		return this.http.request("post", "/api/servers/{id}/command", {
			...options,
			body: { command },
			params: { id }
		});
	}
	/** The newest console lines. */
	async console(id, query = {}, options) {
		const { lines } = await this.http.request("get", "/api/servers/{id}/console", {
			...options,
			params: { id },
			query
		});
		return lines;
	}
	/** Power state and the latest CPU, memory, disk and player numbers. */
	stats(id, options) {
		return this.http.request("get", "/api/servers/{id}/stats", {
			...options,
			params: { id }
		});
	}
	/** Metrics history (CPU, memory, players) with insights. */
	metrics(id, query = {}, options) {
		return this.http.request("get", "/api/servers/{id}/metrics", {
			...options,
			params: { id },
			query
		});
	}
	crashes(id, options) {
		return this.http.request("get", "/api/servers/{id}/crashes", {
			...options,
			params: { id }
		});
	}
	async activity(id, query = {}, options) {
		const { activity } = await this.http.request("get", "/api/servers/{id}/activity", {
			...options,
			params: { id },
			query
		});
		return activity;
	}
	/** Provisioning jobs (deploy, wake, hibernate, redeploy), newest first. */
	jobs(id, options) {
		return this.http.request("get", "/api/servers/{id}/jobs", {
			...options,
			params: { id }
		});
	}
	job(id, jobId, options) {
		return this.http.request("get", "/api/servers/{id}/jobs/{jobId}", {
			...options,
			params: {
				id,
				jobId
			}
		});
	}
	version(id, options) {
		return this.http.request("get", "/api/servers/{id}/version", {
			...options,
			params: { id }
		});
	}
	changeVersion(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/version", {
			...options,
			body,
			params: { id }
		});
	}
	/** Connection details for SFTP clients. */
	sftp(id, options) {
		return this.http.request("get", "/api/servers/{id}/sftp", {
			...options,
			params: { id }
		});
	}
	/**
	* Poll until the server reaches a status, or until `until` returns true.
	* Rejects with a {@link TimeoutError} after `timeoutMs`, and at once when
	* the server ends in `error` or `deleted` instead.
	*
	* ```ts
	* await client.servers.wake(id);
	* const server = await client.servers.waitFor(id, "active");
	* ```
	*/
	async waitFor(id, until, options = {}) {
		const wanted = typeof until === "string" ? [until] : until;
		const done = typeof wanted === "function" ? wanted : (server) => wanted.includes(server.status);
		const deadline = Date.now() + (options.timeoutMs ?? WAIT_TIMEOUT_MS);
		for (;;) {
			const server = await this.get(id, { signal: options.signal });
			if (done(server)) return server;
			if (FINAL_STATUSES.includes(server.status)) throw new GameCloudError(`Server ${id} is ${server.status}: ${server.statusMessage ?? "no details"}`);
			if (Date.now() >= deadline) throw new TimeoutError(`Server ${id} is still ${server.status} after waiting`);
			await new Promise((resolve) => setTimeout(resolve, options.intervalMs ?? WAIT_INTERVAL_MS));
			options.signal?.throwIfAborted();
		}
	}
	/**
	* Open the live connection of a server: console lines, stats, power and
	* status changes as they happen. Reconnects on its own.
	*
	* ```ts
	* const live = client.servers.connect(id, {
	*   console: ({ lines }) => console.log(lines.join("\n")),
	*   stats: ({ stats }) => console.log(stats.players?.online),
	* });
	* live.command("list");
	* ```
	*/
	connect(id, handlers = {}) {
		return new LiveConnection(this.http, id, handlers);
	}
};
var Files = class extends Resource {
	/** Entries of a directory; `""` is the server's data root. */
	list(id, path = "", options) {
		return this.http.request("get", "/api/servers/{id}/files", {
			...options,
			params: { id },
			query: { path }
		});
	}
	/** The content of a text file. */
	async read(id, path, options) {
		const { content } = await this.http.request("get", "/api/servers/{id}/files/content", {
			...options,
			params: { id },
			query: { path }
		});
		return content;
	}
	write(id, path, content, options) {
		return this.http.request("put", "/api/servers/{id}/files/content", {
			...options,
			body: {
				content,
				path
			},
			params: { id }
		});
	}
	mkdir(id, path, options) {
		return this.http.request("post", "/api/servers/{id}/files/mkdir", {
			...options,
			body: { path },
			params: { id }
		});
	}
	rename(id, from, to, options) {
		return this.http.request("post", "/api/servers/{id}/files/rename", {
			...options,
			body: {
				from,
				to
			},
			params: { id }
		});
	}
	copy(id, from, to, options) {
		return this.http.request("post", "/api/servers/{id}/files/copy", {
			...options,
			body: {
				from,
				to
			},
			params: { id }
		});
	}
	delete(id, paths, options) {
		return this.http.request("post", "/api/servers/{id}/files/delete", {
			...options,
			body: { paths },
			params: { id }
		});
	}
	chmod(id, path, mode, options) {
		return this.http.request("post", "/api/servers/{id}/files/chmod", {
			...options,
			body: {
				mode,
				path
			},
			params: { id }
		});
	}
	compress(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/files/compress", {
			...options,
			body,
			params: { id }
		});
	}
	extract(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/files/extract", {
			...options,
			body,
			params: { id }
		});
	}
	/** Make the server download a URL into `path`. */
	pull(id, url, path, options) {
		return this.http.request("post", "/api/servers/{id}/files/pull", {
			...options,
			body: {
				path,
				url
			},
			params: { id }
		});
	}
	search(id, query, options) {
		return this.http.request("get", "/api/servers/{id}/files/search", {
			...options,
			params: { id },
			query
		});
	}
	/** Upload files into the directory `path`. */
	async upload(id, path, files, options) {
		const form = new FormData();
		for (const file of files) {
			const blob = file.data instanceof Blob ? file.data : new Blob([file.data]);
			form.append("files", blob, file.name);
		}
		return await (await this.http.send("post", "/api/servers/{id}/files/upload", {
			...options,
			params: { id },
			query: { path },
			rawBody: form
		})).json();
	}
	/** Download a file. The answer's `body` is a stream; `.bytes()` reads it all. */
	download(id, path, options) {
		return this.http.send("get", "/api/servers/{id}/files/download", {
			...options,
			params: { id },
			query: { path }
		});
	}
};
var Backups = class extends Resource {
	list(id, options) {
		return this.http.request("get", "/api/servers/{id}/backups", {
			...options,
			params: { id }
		});
	}
	create(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/backups", {
			...options,
			body,
			params: { id }
		});
	}
	restore(id, backupId, options) {
		return this.http.request("post", "/api/servers/{id}/backups/{backupId}/restore", {
			...options,
			params: {
				backupId,
				id
			}
		});
	}
	copyOffsite(id, backupId, options) {
		return this.http.request("post", "/api/servers/{id}/backups/{backupId}/offsite", {
			...options,
			params: {
				backupId,
				id
			}
		});
	}
	delete(id, backupId, query = {}, options) {
		return this.http.request("delete", "/api/servers/{id}/backups/{backupId}", {
			...options,
			params: {
				backupId,
				id
			},
			query
		});
	}
	/** A short-lived link to download an offsite backup. */
	async downloadUrl(id, backupId, options) {
		const location = (await this.http.send("get", "/api/servers/{id}/backups/{backupId}/download", {
			...options,
			params: {
				backupId,
				id
			}
		})).headers.get("location");
		if (!location) throw new GameCloudError("The API did not return a download link");
		return location;
	}
};
var Schedules = class extends Resource {
	list(id, options) {
		return this.http.request("get", "/api/servers/{id}/schedules", {
			...options,
			params: { id }
		});
	}
	create(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/schedules", {
			...options,
			body,
			params: { id }
		});
	}
	update(id, scheduleId, body, options) {
		return this.http.request("patch", "/api/servers/{id}/schedules/{scheduleId}", {
			...options,
			body,
			params: {
				id,
				scheduleId
			}
		});
	}
	delete(id, scheduleId, options) {
		return this.http.request("delete", "/api/servers/{id}/schedules/{scheduleId}", {
			...options,
			params: {
				id,
				scheduleId
			}
		});
	}
	run(id, scheduleId, options) {
		return this.http.request("post", "/api/servers/{id}/schedules/{scheduleId}/run", {
			...options,
			params: {
				id,
				scheduleId
			}
		});
	}
};
var Players = class extends Resource {
	/** Who is online right now. */
	list(id, options) {
		return this.http.request("get", "/api/servers/{id}/players", {
			...options,
			params: { id }
		});
	}
	/** Kick, ban, op or whitelist a player. */
	action(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/players/action", {
			...options,
			body,
			params: { id }
		});
	}
	/** The op, whitelist and ban lists. */
	lists(id, options) {
		return this.http.request("get", "/api/servers/{id}/players/lists", {
			...options,
			params: { id }
		});
	}
};
var Mods = class extends Resource {
	installed(id, options) {
		return this.http.request("get", "/api/servers/{id}/mods", {
			...options,
			params: { id }
		});
	}
	search(id, query = {}, options) {
		return this.http.request("get", "/api/servers/{id}/mods/search", {
			...options,
			params: { id },
			query
		});
	}
	versions(id, projectId, query = {}, options) {
		return this.http.request("get", "/api/servers/{id}/mods/projects/{projectId}/versions", {
			...options,
			params: {
				id,
				projectId
			},
			query
		});
	}
	install(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/mods/install", {
			...options,
			body,
			params: { id }
		});
	}
	remove(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/mods/remove", {
			...options,
			body,
			params: { id }
		});
	}
};
var Worlds = class extends Resource {
	list(id, options) {
		return this.http.request("get", "/api/servers/{id}/worlds", {
			...options,
			params: { id }
		});
	}
	activate(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/worlds/activate", {
			...options,
			body,
			params: { id }
		});
	}
	reset(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/worlds/reset", {
			...options,
			body,
			params: { id }
		});
	}
	import(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/worlds/import", {
			...options,
			body,
			params: { id }
		});
	}
	/** Pack a world into a zip in the server's files. */
	export(id, name, options) {
		return this.http.request("post", "/api/servers/{id}/worlds/download", {
			...options,
			body: { name },
			params: { id }
		});
	}
	delete(id, name, options) {
		return this.http.request("delete", "/api/servers/{id}/worlds/{name}", {
			...options,
			params: {
				id,
				name
			}
		});
	}
};
var Notifications = class extends Resource {
	list(id, options) {
		return this.http.request("get", "/api/servers/{id}/notifications", {
			...options,
			params: { id }
		});
	}
	/**
	* Add a Discord, Slack, email or webhook channel. For a webhook the
	* answer carries the signing secret once; keep it for
	* {@link verifyWebhook}.
	*/
	create(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/notifications", {
			...options,
			body,
			params: { id }
		});
	}
	update(id, channelId, body, options) {
		return this.http.request("patch", "/api/servers/{id}/notifications/{nid}", {
			...options,
			body,
			params: {
				id,
				nid: channelId
			}
		});
	}
	delete(id, channelId, options) {
		return this.http.request("delete", "/api/servers/{id}/notifications/{nid}", {
			...options,
			params: {
				id,
				nid: channelId
			}
		});
	}
	/** Send a test delivery to the channel. */
	test(id, channelId, options) {
		return this.http.request("post", "/api/servers/{id}/notifications/{nid}/test", {
			...options,
			params: {
				id,
				nid: channelId
			}
		});
	}
};
var Domains = class extends Resource {
	list(id, options) {
		return this.http.request("get", "/api/servers/{id}/domains", {
			...options,
			params: { id }
		});
	}
	add(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/domains", {
			...options,
			body,
			params: { id }
		});
	}
	verify(id, host, options) {
		return this.http.request("post", "/api/servers/{id}/domains/{host}/verify", {
			...options,
			params: {
				host,
				id
			}
		});
	}
	remove(id, host, options) {
		return this.http.request("delete", "/api/servers/{id}/domains/{host}", {
			...options,
			params: {
				host,
				id
			}
		});
	}
	/** Whether a vanity subdomain label is free. */
	available(label, options) {
		return this.http.request("get", "/api/subdomains/{label}/available", {
			...options,
			params: { label }
		});
	}
};
var Members = class extends Resource {
	/** Members and open invites. Needs an owner key. */
	list(id, options) {
		return this.http.request("get", "/api/servers/{id}/members", {
			...options,
			params: { id }
		});
	}
	invite(id, body, options) {
		return this.http.request("post", "/api/servers/{id}/members/invites", {
			...options,
			body,
			params: { id }
		});
	}
	revokeInvite(id, inviteId, options) {
		return this.http.request("delete", "/api/servers/{id}/members/invites/{inviteId}", {
			...options,
			params: {
				id,
				inviteId
			}
		});
	}
	update(id, memberId, body, options) {
		return this.http.request("patch", "/api/servers/{id}/members/{memberId}", {
			...options,
			body,
			params: {
				id,
				memberId
			}
		});
	}
	/** Remove a member; `"me"` leaves a server shared with you. */
	remove(id, memberId, options) {
		return this.http.request("delete", "/api/servers/{id}/members/{memberId}", {
			...options,
			params: {
				id,
				memberId
			}
		});
	}
};
/** Routes that need no API key. */
var Platform = class extends Resource {
	/** Games, plans, locations and platform features. */
	catalog(options) {
		return this.http.request("get", "/api/catalog", options);
	}
	/** Live stock per plan and location. */
	availability(options) {
		return this.http.request("get", "/api/plans/availability", options);
	}
	minecraftVersions(query, options) {
		return this.http.request("get", "/api/catalog/minecraft/versions", {
			...options,
			query
		});
	}
	/** Platform status and uptime history. */
	status(options) {
		return this.http.request("get", "/api/status", options);
	}
	/** The public status of a server that turned its status page on. */
	serverStatus(label, options) {
		return this.http.request("get", "/api/public/servers/{label}", {
			...options,
			params: { label }
		});
	}
	/** Wake a sleeping server that allows public wakes. */
	wakeServer(label, body = {}, options) {
		return this.http.request("post", "/api/public/servers/{label}/wake", {
			...options,
			body,
			params: { label }
		});
	}
};
var Account = class extends Resource {
	/** The account behind the API key. */
	get(options) {
		return this.http.request("get", "/api/account", options);
	}
};
// src/client.ts
/**
* Client of the Alchemy Game Cloud API.
*
* ```ts
* import { GameCloud } from "@amajorai/gamecloud";
*
* const client = new GameCloud(); // reads AGC_KEY
* for (const server of await client.servers.list()) {
*   console.log(server.name, server.status, server.connectAddress);
* }
* ```
*
* Create the key in the panel under Account, API keys. A key can never do
* more than its scope, and never more than you can do yourself.
*/
var GameCloud = class extends HttpClient {
	account;
	backups;
	domains;
	files;
	members;
	mods;
	notifications;
	/** Catalog, stock and status: routes that need no key. */
	platform;
	players;
	schedules;
	servers;
	worlds;
	constructor(options = {}) {
		super(options);
		this.account = new Account(this);
		this.backups = new Backups(this);
		this.domains = new Domains(this);
		this.files = new Files(this);
		this.members = new Members(this);
		this.mods = new Mods(this);
		this.notifications = new Notifications(this);
		this.platform = new Platform(this);
		this.players = new Players(this);
		this.schedules = new Schedules(this);
		this.servers = new Servers(this);
		this.worlds = new Worlds(this);
	}
};
export { DEFAULT_BASE_URL as a, ApiError as c, TimeoutError as d, WebhookVerificationError as f, BASE_URL_ENV as i, ConnectionError as l, LiveConnection as n, HttpClient as o, isApiError as p, API_KEY_ENV as r, VERSION as s, GameCloud as t, GameCloudError as u };
