"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

import { saveBlob } from "@/lib/download-file";

import { DownloadButton } from "../download-button";

const FILE_NAME = "renown-recovery-codes.txt";

function fileText(codes: string[]): string {
	return [
		"Renown recovery codes",
		"Each code works once when you cannot use your authenticator app.",
		"Keep them somewhere safe and private.",
		"",
		...codes,
		"",
	].join("\n");
}

/** Recovery codes, shown once, with download and copy. */
export function BackupCodes({
	codes,
	onDone,
}: {
	codes: string[];
	onDone: () => void;
}) {
	const [copied, setCopied] = useState(false);
	// They are shown once: a reload or a closed tab asks first.
	useEffect(() => {
		const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", onUnload);
		return () => window.removeEventListener("beforeunload", onUnload);
	}, []);
	const copy = async () => {
		try {
			await navigator.clipboard.writeText(codes.join("\n"));
			setCopied(true);
		} catch {
			toast.error("Could not copy. Download the codes or write them down.");
		}
	};
	return (
		<div className="rn-sec__codes-box">
			<p>
				Recovery codes. Each one works once if you lose your authenticator app.
				Save them now: we show them only this time.
			</p>
			<ol className="rn-sec__codes">
				{codes.map((code) => (
					<li key={code}>{code}</li>
				))}
			</ol>
			<div className="rn-sec__actions">
				<DownloadButton
					className="rn-btn rn-btn--sm"
					label="Download"
					name="Download the codes"
					onDownload={(report) => {
						saveBlob(
							new Blob([fileText(codes)], { type: "text/plain" }),
							FILE_NAME
						);
						report(1);
					}}
				/>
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
