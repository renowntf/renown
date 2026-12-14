"use client";

// The last net: the site's own frame (app/layout.tsx) crashed, so this page
// draws its own, plain, with the error's id and a way to report it.

import { useEffect, useState } from "react";

import { reportClientError } from "@/lib/trace/trace-send";

const PAGE: React.CSSProperties = {
	background: "#2a2725",
	color: "#f4ead7",
	display: "grid",
	fontFamily: "system-ui, sans-serif",
	margin: 0,
	minHeight: "100dvh",
	placeItems: "center",
};

const SHEET: React.CSSProperties = {
	background: "#f4ead7",
	borderRadius: 6,
	color: "#2a2725",
	display: "grid",
	gap: 14,
	maxWidth: 440,
	padding: "28px 28px 24px",
	width: "calc(100% - 32px)",
};

const BUTTON: React.CSSProperties = {
	background: "#b8383b",
	border: 0,
	borderRadius: 4,
	color: "#fff3e2",
	cursor: "pointer",
	font: "inherit",
	fontWeight: 700,
	padding: "12px 16px",
	textAlign: "center",
	textDecoration: "none",
};

export default function GlobalError({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	const [errorId, setErrorId] = useState<string | null>(null);
	useEffect(() => {
		setErrorId(reportClientError(error, "render"));
	}, [error]);

	return (
		<html lang="en">
			<body style={PAGE}>
				<main style={SHEET}>
					<h1 style={{ fontSize: 28, margin: 0 }}>Renown crashed</h1>
					<p style={{ lineHeight: 1.5, margin: 0 }}>
						The site stopped on an error. It was logged with the steps that led
						here. Try again, and if it keeps happening, report it.
					</p>
					{errorId ? (
						<p data-testid="error-id" style={{ margin: 0 }}>
							Error id <b style={{ userSelect: "all" }}>{errorId}</b>
						</p>
					) : null}
					<button onClick={reset} style={BUTTON} type="button">
						Try again
					</button>
					{errorId ? (
						<a
							href={`/report?error=${encodeURIComponent(errorId)}`}
							style={{ ...BUTTON, background: "#395c78" }}
						>
							Report this problem
						</a>
					) : null}
				</main>
			</body>
		</html>
	);
}
