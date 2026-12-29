import type { BusEvent, EventBus } from "./bus";
import { createMemoryBus } from "./memory-bus";

// How to publish: call `publishEvent(topic, type, data)` from the write path
// where the change happens (after the write succeeded), never from a timer.
// The topic is the internal one: `queue:<steamId>`, `party:<partyId>`,
// `chat`. Streams that follow it get it at once (routes/events.ts).

export type { BusEvent, EventBus } from "./bus";

const bus: EventBus = createMemoryBus();

/** The bus every publisher and stream uses. */
export function eventBus(): EventBus {
	return bus;
}

/** Passes on something of the moment (bus.ts `pass`). It never throws. */
export function passEvent(topic: string, type: string, data: unknown): void {
	try {
		bus.pass(topic, type, data);
	} catch {
		// The next one comes in a moment.
	}
}

/** Publishes one event. It never throws: a push must not fail a write. */
export function publishEvent(
	topic: string,
	type: string,
	data: unknown
): BusEvent | null {
	try {
		return bus.publish(topic, type, data);
	} catch {
		return null;
	}
}
