"use client";

// The screen a crashed page shows (app/error.tsx): the error is sent with the
// player's last steps (lib/trace/trace-send.ts) and its id shows here, so the
// player can try again, copy the id or report it with the id attached. A page
// that missed a file of the site has to load in full: drawing it again would
// miss the same file.

import Link from "next/link";
import { useEffect, useState } from "react";

import { SoloFrame } from "@/components/portal/solo-frame";
import { isStaleCodeError } from "@/lib/fresh-build";
import { reportClientError } from "@/lib/trace/trace-send";

import { CopyId } from "./copy-id";

export function ErrorSheet({
	error,
	reset,
}: {
	error: Error & { digest?: string };
	reset: () => void;
}) {
	const [errorId, setErrorId] = useState<string | null>(null);
	const missedFile = isStaleCodeError(error);

	useEffect(() => {
		setErrorId(reportClientError(error, "render"));
	}, [error]);

	return (
		<SoloFrame kicker="Mann Co. incident desk" testId="error-screen">
			<section
				aria-labelledby="renown-error-title"
				className="rn-paper rn-form rn-lost"
			>
				<p className="rn-eyebrow">Something broke</p>
				<h1 id="renown-error-title">
					{missedFile ? "This screen did not load" : "This screen crashed"}
				</h1>
				<span className="rn-stamp">Fault</span>
				<p>
					{missedFile
						? "A part of the page did not reach you, most often because the site was just updated. Load it again, and if it keeps happening, send a report: the error id goes with it."
						: "The page stopped on an error. It was logged with the steps that led here. Try again, and if it keeps happening, send a report: the error id goes with it."}
				</p>
				{errorId ? (
					<p className="rn-form__fact" data-testid="error-id">
						<span>Error id</span>
						<b>{errorId}</b>
					</p>
				) : null}
				<button
					className="rn-btn rn-btn--go"
					onClick={missedFile ? () => window.location.reload() : reset}
					type="button"
				>
					{missedFile ? "Load again" : "Try again"}
				</button>
				{errorId ? (
					<div className="rn-form__row rn-form__row--pair">
						<CopyId id={errorId} label="Copy error id" />
						<Link
							className="rn-btn"
							href={`/report?error=${encodeURIComponent(errorId)}`}
						>
							Report this problem
						</Link>
					</div>
				) : null}
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}
