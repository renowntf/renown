// Several asks for the same thing can be on their way at once: a timer, a
// push and a tab that comes back. Their answers can come in any order, and an
// old one must never replace a newer one.

/**
 * Call the returned function for each ask. What it answers says, once the
 * answer is here, whether it is still news: true, unless the answer of a
 * later ask was taken already.
 */
export function answersInOrder(): () => () => boolean {
	let asked = 0;
	let taken = 0;
	return () => {
		asked += 1;
		const turn = asked;
		return () => {
			if (turn < taken) {
				return false;
			}
			taken = turn;
			return true;
		};
	};
}
