import { EVENT_RESUME_MS } from "@renown/game-data";

import type {
	BusEvent,
	BusListener,
	EventBus,
	SubscribeOptions,
	Subscription,
} from "./bus";

// The in-process bus. Events are kept for `EVENT_RESUME_MS` (at most
// `KEPT_MAX` of them) so a stream that reconnects gets what it missed.

/** The most events kept for resuming, whatever their age. */
const KEPT_MAX = 5000;

export function createMemoryBus(now: () => number = Date.now): EventBus {
	// Ids start from the clock, so they are higher after a restart and an id
	// from before it can never look current.
	const firstId = now() * 1000;
	let lastId = firstId;
	const kept: BusEvent[] = [];
	/** Listeners by topic, each with whether it is counted. */
	const byTopic = new Map<string, Map<BusListener, boolean>>();
	const watchers = new Map<string, Set<(count: number) => void>>();

	const count = (topic: string) => {
		let total = 0;
		for (const counted of byTopic.get(topic)?.values() ?? []) {
			total += counted ? 1 : 0;
		}
		return total;
	};

	const tell = (topic: string) => {
		const size = count(topic);
		for (const watcher of watchers.get(topic) ?? []) {
			try {
				watcher(size);
			} catch {
				// A watcher's fault never breaks a subscribe.
			}
		}
	};

	const trim = (at: number) => {
		while (
			kept.length > KEPT_MAX ||
			(kept[0] && at - kept[0].at > EVENT_RESUME_MS)
		) {
			kept.shift();
		}
	};

	const deliver = (event: BusEvent, listener: BusListener) => {
		try {
			listener(event);
		} catch {
			// One broken stream never stops the others.
		}
	};

	return {
		get lastId() {
			return lastId;
		},
		listeners: count,
		pass(topic, type, data) {
			// It goes out under the last event's id, so a stream that resumes
			// after it misses nothing and sees nothing twice.
			const event: BusEvent = { at: now(), data, id: lastId, topic, type };
			for (const listener of [...(byTopic.get(topic)?.keys() ?? [])]) {
				deliver(event, listener);
			}
		},
		publish(topic, type, data) {
			const at = now();
			lastId += 1;
			const event: BusEvent = { at, data, id: lastId, topic, type };
			kept.push(event);
			trim(at);
			for (const listener of [...(byTopic.get(topic)?.keys() ?? [])]) {
				deliver(event, listener);
			}
			return event;
		},
		subscribe(topics, listener, options: SubscribeOptions = {}): Subscription {
			const wanted = new Set(topics);
			let resumed = true;
			const afterId = options.afterId;
			if (typeof afterId === "number" && afterId < lastId) {
				trim(now());
				const oldest = kept[0];
				// Resumable when nothing after `afterId` was dropped: it is no
				// older than the first kept event, and from this process.
				resumed =
					afterId >= firstId &&
					oldest !== undefined &&
					afterId >= oldest.id - 1;
				if (resumed) {
					for (const event of kept) {
						if (event.id > afterId && wanted.has(event.topic)) {
							deliver(event, listener);
						}
					}
				}
			}
			const counted = options.uncounted !== true;
			for (const topic of wanted) {
				const listeners = byTopic.get(topic) ?? new Map<BusListener, boolean>();
				listeners.set(listener, counted);
				byTopic.set(topic, listeners);
			}
			// Watchers hear of it once the listener follows all its topics: an
			// event a watcher publishes at once (the live counts, when a chat
			// opens) then reaches the new listener too, whatever the order.
			if (counted) {
				for (const topic of wanted) {
					tell(topic);
				}
			}
			let open = true;
			return {
				resumed,
				unsubscribe() {
					if (!open) {
						return;
					}
					open = false;
					for (const topic of wanted) {
						const listeners = byTopic.get(topic);
						listeners?.delete(listener);
						if (listeners?.size === 0) {
							byTopic.delete(topic);
						}
					}
					// Off every topic first: a listener that left gets no event.
					if (counted) {
						for (const topic of wanted) {
							tell(topic);
						}
					}
				},
			};
		},
		watchListeners(topic, onChange) {
			const set = watchers.get(topic) ?? new Set();
			set.add(onChange);
			watchers.set(topic, set);
			return () => {
				set.delete(onChange);
			};
		},
	};
}
