"use client";

import { type CSSProperties, useCallback, useEffect, useState } from "react";

import type { BrandColour } from "./brand-facts";

/** A colour chip that copies its hex code when pressed. */
export function CopyHex({ colour }: { colour: BrandColour }) {
	const [copied, setCopied] = useState(false);

	useEffect(() => {
		if (!copied) {
			return;
		}
		const timer = window.setTimeout(() => setCopied(false), 1600);
		return () => window.clearTimeout(timer);
	}, [copied]);

	const copy = useCallback(async () => {
		try {
			await navigator.clipboard.writeText(colour.hex);
			setCopied(true);
		} catch {
			// No clipboard (an insecure page or a refused permission): the code
			// is on the chip to copy by hand.
		}
	}, [colour.hex]);

	return (
		<button
			className="bk-swatch"
			data-ink={colour.ink}
			onClick={copy}
			style={{ "--bk-swatch": colour.hex } as CSSProperties}
			type="button"
		>
			<span className="bk-swatch__name">{colour.name}</span>
			<span className="bk-swatch__hex">{colour.hex}</span>
			<span className="bk-swatch__use">{colour.use}</span>
			<span aria-live="polite" className="bk-swatch__copied" data-on={copied}>
				{copied ? "Copied" : "Copy"}
			</span>
		</button>
	);
}
