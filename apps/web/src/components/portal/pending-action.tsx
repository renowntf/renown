// The order sheet's action until the play gate, the servers and the party
// have answered: the big button, grey, at the size it will have. Under it a
// merc who was signed in here last (lib/merc-mark.ts) gets the room of what
// comes with the answers: the queue's ping line, or the recruit card while
// the servers are closed. A guest gets neither, so no hole stays behind
// (.pl-hold, styles/play/order-sheet.css).

import type { EnlistmentState } from "../enlistment";
import { SkelBar } from "../skeleton-bars";

/** How much taller the enlisted block is than this button (enlist.css). */
const ENLISTED_ROOM = 162;

export function PendingAction({
	gate,
}: {
	gate: Pick<EnlistmentState, "open" | "recruits">;
}) {
	// The count is known, so the "closed" is an answer and not a guess.
	const enlisting = !gate.open && gate.recruits !== null;
	return (
		<div className="pl-go" data-testid="play-action">
			<button className="rn-btn rn-btn--xl" disabled type="button">
				Play
				<small aria-hidden="true">&nbsp;</small>
			</button>
			{enlisting ? (
				<SkelBar className="pl-hold" height={ENLISTED_ROOM} />
			) : (
				<div aria-hidden="true" className="mm-line pl-hold">
					&nbsp;
					<SkelBar height={13} width="130px" />
				</div>
			)}
		</div>
	);
}
