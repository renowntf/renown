// Every loading state on Renown draws the repo's one skeleton loader
// (@renown/ui Skeleton) in the Renown look (.rn-skel, styles/base/
// tabs-and-meters.css): bars where the content will be, never a spinner and
// never "Loading" words on screen. A screen reader hears the frame's label.

import { Skeleton } from "@renown/ui/components/skeleton";
import { cn } from "@renown/ui/lib/utils";
import type { ReactNode } from "react";

interface SkelBarProps {
	className?: string;
	/** In px; the CSS (or the frame's) height when left out. */
	height?: number;
	/** A badge or a coin: a circle. */
	round?: boolean;
	/** A CSS width ("60%", "48px"); full width when left out. */
	width?: string;
}

/** One bar of a skeleton: the shape of a line, a field or a badge. */
export function SkelBar({ className, height, round, width }: SkelBarProps) {
	return (
		<Skeleton
			aria-hidden="true"
			className={cn("rn-skel", round && "rn-skel--round", className)}
			style={{ height, width }}
		/>
	);
}

/** A skeleton's frame: busy, and named for a screen reader. */
export function SkelFrame({
	children,
	className,
	label,
}: {
	children: ReactNode;
	className?: string;
	label: string;
}) {
	return (
		<div aria-busy="true" className={className} role="status">
			<span className="sr-only">{label}</span>
			{children}
		</div>
	);
}

/** A stack of bars, one per width, for a screen or a form on its way. */
export function SkelLines({
	className,
	height = 18,
	label,
	widths,
}: {
	className?: string;
	height?: number;
	label: string;
	widths: readonly string[];
}) {
	return (
		<SkelFrame className={cn("rn-skel-lines", className)} label={label}>
			{widths.map((width, line) => (
				// biome-ignore lint/suspicious/noArrayIndexKey: the bars never move
				<SkelBar height={height} key={line} width={width} />
			))}
		</SkelFrame>
	);
}
