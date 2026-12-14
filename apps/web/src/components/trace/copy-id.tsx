"use client";

// A button that copies an id (an error id, a report id) and says Copied.

import { useState } from "react";
import { toast } from "sonner";

export function CopyId({
	className = "rn-btn",
	id,
	label = "Copy id",
}: {
	className?: string;
	id: string;
	label?: string;
}) {
	const [copied, setCopied] = useState(false);
	async function copy() {
		try {
			await navigator.clipboard.writeText(id);
			setCopied(true);
			window.setTimeout(() => setCopied(false), 2400);
		} catch {
			toast.error("Could not copy. Select the id and copy it by hand.");
		}
	}
	return (
		<button
			aria-live="polite"
			className={className}
			onClick={() => void copy()}
			type="button"
		>
			{copied ? "Copied" : label}
		</button>
	);
}
