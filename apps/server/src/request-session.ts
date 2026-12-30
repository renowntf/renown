/**
 * Reads something from a request's headers once per request: whoever asks
 * again with the same `Headers` object gets the same answer. Another request
 * has other headers, so nothing is ever shared between two requests, and the
 * answer goes with the request. A failed read is not shared: the next one
 * who asks reads again.
 */
export function oncePerRequest<T>(
	read: (headers: Headers) => Promise<T>
): (headers: Headers) => Promise<T> {
	const answers = new WeakMap<Headers, Promise<T>>();
	return (headers) => {
		const known = answers.get(headers);
		if (known) {
			return known;
		}
		const answer = read(headers).catch((error: unknown) => {
			answers.delete(headers);
			throw error;
		});
		answers.set(headers, answer);
		return answer;
	};
}
