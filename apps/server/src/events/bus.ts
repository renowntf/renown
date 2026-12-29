// The event bus: what the API pushes to open streams (routes/events.ts) and
// to held requests (the game servers' chat long poll). Callers only see this
// interface, so an in-process bus (memory-bus.ts, prod runs one API
// instance) can be replaced by a Redis or MongoDB one without touching them.

export interface BusEvent {
	/** When it was published, in ms. */
	at: number;
	data: unknown;
	/** Increasing across the process, and higher after a restart. */
	id: number;
	/** The internal topic: `queue:<steamId>`, never `queue:me`. */
	topic: string;
	type: string;
}

export type BusListener = (event: BusEvent) => void;

export interface SubscribeOptions {
	/**
	 * Replays the kept events after this id first (Last-Event-ID). When the
	 * bus no longer reaches back that far, `resumed` is false and nothing is
	 * replayed: the caller should fetch again.
	 */
	afterId?: number | null;
	/** Not counted as a listener: a held request, not an open stream. */
	uncounted?: boolean;
}

export interface Subscription {
	resumed: boolean;
	unsubscribe(): void;
}

export interface EventBus {
	/**
	 * Sends something of the moment (where a merc looks) to everyone following
	 * its topic now, and keeps nothing: a stream that comes back does not get
	 * it, and it takes no id of its own.
	 */
	pass(topic: string, type: string, data: unknown): void;
	/** Sends an event to everyone following its topic now. */
	publish(topic: string, type: string, data: unknown): BusEvent;
	subscribe(
		topics: readonly string[],
		listener: BusListener,
		options?: SubscribeOptions
	): Subscription;
	/** Counted listeners of a topic now. */
	listeners(topic: string): number;
	/** Calls `onChange` with the new count whenever a topic's count changes. */
	watchListeners(topic: string, onChange: (count: number) => void): () => void;
	/** The newest event id, or the id before the first one. */
	readonly lastId: number;
}
