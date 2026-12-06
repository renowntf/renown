"use client";

import { useState } from "react";

const FILE_NAME = "renown-backup-codes.txt";

function fileText(codes: string[]): string {
	return [
		"Renown backup codes",
		"Each code signs you in once when you cannot use your authenticator app.",
		"Keep them somewhere safe and private.",
		"",
		...codes,
		"",
	].join("\n");
}

/** Backup codes, shown once, with download and copy. */
export function BackupCodes({
	codes,
	onDone,
}: {
	codes: string[];
	onDone: () => void;
}) {
	const [copied, setCopied] = useState(false);
	const download = () => {
		const url = URL.createObjectURL(
			new Blob([fileText(codes)], { type: "text/plain" })
		);
		const link = document.createElement("a");
		link.href = url;
		link.download = FILE_NAME;
		link.click();
		URL.revokeObjectURL(url);
	};
	const copy = async () => {
		await navigator.clipboard.writeText(codes.join("\n"));
		setCopied(true);
	};
	return (
		<div className="rn-sec__codes-box">
			<p>
				Each code signs you in once if you lose your authenticator app. Save
				them now: we show them only this time.
			</p>
			<ol className="rn-sec__codes">
				{codes.map((code) => (
					<li key={code}>{code}</li>
				))}
			</ol>
			<div className="rn-sec__actions">
				<button className="rn-btn rn-btn--sm" onClick={download} type="button">
					Download
				</button>
				<button className="rn-btn rn-btn--sm" onClick={copy} type="button">
					{copied ? "Copied" : "Copy"}
				</button>
				<button
					className="rn-btn rn-btn--sm rn-btn--go"
					onClick={onDone}
					type="button"
				>
					I saved them
				</button>
			</div>
		</div>
	);
}
