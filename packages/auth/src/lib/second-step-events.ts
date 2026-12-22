// What happens to an account's second step, for the API to log and to tell
// the person. The auth package knows no log and no inbox; the API registers
// one handler at start (apps/server index.ts).

export type SecondStepEventKind =
	| "app_added"
	| "app_removed"
	| "check_failed"
	| "code_used"
	| "codes_made"
	| "locked"
	| "passkey_added"
	| "passkey_removed";

export interface SecondStepEvent {
	kind: SecondStepEventKind;
	userId: string;
}

export type SecondStepEventHandler = (event: SecondStepEvent) => Promise<void>;

let eventHandler: SecondStepEventHandler | null = null;

/** The API registers what follows an event. Null removes it. */
export function setSecondStepEvents(handler: SecondStepEventHandler | null) {
	eventHandler = handler;
}

/** Reports an event. A log that is down never undoes what the person did. */
export async function reportSecondStep(
	event: SecondStepEvent,
	logger: { error(message: string, ...rest: unknown[]): void }
): Promise<void> {
	try {
		await eventHandler?.(event);
	} catch (error) {
		logger.error(`Could not note the second step event ${event.kind}`, error);
	}
}
