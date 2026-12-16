"use client";

// A page that crashed: its error is logged and its id shown
// (components/trace/error-sheet.tsx). It imports no stylesheet: Next preloads
// an error screen's own one on every page, where nothing uses it.

import { ErrorSheet } from "@/components/trace/error-sheet";

export default function PageError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return <ErrorSheet error={error} reset={reset} />;
}
