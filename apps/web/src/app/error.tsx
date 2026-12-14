"use client";

// A page that crashed: its error is logged and its id shown
// (components/trace/error-sheet.tsx).

import { ErrorSheet } from "@/components/trace/error-sheet";

import "../styles/trace.css";

export default function PageError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	return <ErrorSheet error={error} reset={reset} />;
}
