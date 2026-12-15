// The merc's standing with the queue (game-data conduct.ts), where the Play
// button is: a cooldown closes the queue and counts down, a warning says what
// the next leave or missed match costs. A clean record shows nothing.

import { cooldownWait, type QueueConduct } from "@renown/game-data";

/** Until when the queue is closed to the merc (ms), or null when it is open. */
export function cooldownEnd(
	conduct: QueueConduct | null | undefined,
	now: number
): number | null {
	const until = Date.parse(conduct?.cooldownUntil ?? "");
	return Number.isFinite(until) && until > now ? until : null;
}

/** The small line of the Find a game button while the queue is closed. */
export function cooldownButtonLine(until: number, now: number): string {
	return `Queue opens again in ${cooldownWait(until, now)}`;
}

export function ConductNote({
	conduct,
	now,
}: {
	conduct: QueueConduct | null | undefined;
	now: number;
}) {
	const until = cooldownEnd(conduct, now);
	if (until !== null) {
		return (
			<p
				className="is-cooldown pt-conduct"
				data-testid="queue-cooldown"
				role="note"
			>
				<b>{`Queue cooldown: ${cooldownWait(until, now)}`}</b>
				{conduct?.line ? <span>{conduct.line}</span> : null}
			</p>
		);
	}
	// The cooldown ran out since the last answer: its line is out of date, so
	// only the warning for next time stays.
	if (!conduct?.line || conduct.cooldownUntil) {
		return null;
	}
	return (
		<p className="pt-conduct" data-testid="queue-warning" role="note">
			<span>{conduct.line}</span>
		</p>
	);
}

/**
 * Over Cancel once a match is ready: leaving now is a declined match. Only
 * while that counts for this merc (Admin's queue penalties are on).
 */
export function DeclineWarning({
	conduct,
}: {
	conduct: QueueConduct | null | undefined;
}) {
	if (!conduct?.counts) {
		return null;
	}
	return (
		<p className="pt-conduct" data-testid="decline-warning" role="note">
			<b>Your slot is held</b>
			<span>Cancelling now counts as leaving a found match.</span>
		</p>
	);
}
