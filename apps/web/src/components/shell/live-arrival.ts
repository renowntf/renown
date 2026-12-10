// The queue bar's way to the live board: tapped while a match is on, it
// marks the arrival and goes to the lobby, which opens the live board once
// on arrival (lobby/lobby-view.tsx). One tab, one page: a plain flag is
// enough, and taking it clears it, so the board opens only that once.

let liveArrival = false;

/** Asks the lobby to open the live board when it next shows. */
export function markLiveArrival(): void {
	liveArrival = true;
}

/** True once after markLiveArrival, then false again. */
export function takeLiveArrival(): boolean {
	const asked = liveArrival;
	liveArrival = false;
	return asked;
}
