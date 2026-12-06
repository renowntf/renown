"use client";

import { useCallback, useState } from "react";

const FALLBACK = "That did not work. Try again.";

/** Runs a handler with a pending flag and keeps its error message. */
export function useAction() {
	const [pending, setPending] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const run = useCallback(
		async <T>(action: () => Promise<T>): Promise<T | undefined> => {
			setPending(true);
			setError(null);
			try {
				return await action();
			} catch (caught) {
				setError(
					caught instanceof Error && caught.message ? caught.message : FALLBACK
				);
			} finally {
				setPending(false);
			}
		},
		[]
	);

	const clear = useCallback(() => setError(null), []);

	return { clear, error, pending, run };
}
