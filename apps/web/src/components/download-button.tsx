"use client";

// A download where the whole button is the progress bar (#224). Adapted from
// beUI's Download Button (beui.dev/micro-interactions/download-button, MIT):
// the fill sweeps across as the file comes in, the label turns light where the
// fill has passed, then the button folds into a round check badge and opens
// back out. It wears the look it is given (rn-btn, sh-btn, a drawer row);
// download-button.css adds the fill, the stripes, the drop and the fold.

import {
	type CSSProperties,
	type ReactNode,
	useEffect,
	useRef,
	useState,
} from "react";

import { playSound } from "./sound";

// The share button first: the download button is laid over its look.
import "../styles/share.css";
import "../styles/download-button.css";

type Phase = "idle" | "working" | "done";

/** The badge holds this long before it opens back into the button. */
const DONE_MS = 1300;
/** The fill's last sweep and the fold back out (download-button.css). */
const SWEEP_MS = 320;

type Props = {
	/** The button's look: the site's own classes. */
	className?: string;
	/** Fold into a round badge when done; a full-width row keeps its shape. */
	fold?: boolean;
	label: ReactNode;
	/** The class of the tile around the arrow, for a drawer row. */
	markClassName?: string;
	/** The button's name while idle, when the label alone does not say it. */
	name?: string;
	onDone?: () => void;
	/** Runs the download: call report with 0 to 1; throw to go back to idle. */
	onDownload: (report: (progress: number) => void) => unknown;
	onError?: (error: unknown) => void;
	role?: string;
	slot?: string;
};

function Arrow() {
	return (
		<svg
			aria-hidden="true"
			className="dl-btn__icon"
			fill="none"
			height="16"
			stroke="currentColor"
			strokeLinecap="round"
			strokeLinejoin="round"
			strokeWidth={2.4}
			viewBox="0 0 24 24"
			width="16"
		>
			<path d="M4 15v3a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-3" />
			<g className="dl-btn__arrow">
				<path d="M12 3v11" />
				<path d="M7.5 9.5 12 14l4.5-4.5" />
			</g>
		</svg>
	);
}

export function DownloadButton({
	className,
	fold = true,
	label,
	markClassName,
	name,
	onDone,
	onDownload,
	onError,
	role,
	slot,
}: Props) {
	const [phase, setPhase] = useState<Phase>("idle");
	const [percent, setPercent] = useState(0);
	const [size, setSize] = useState<{ height: number; width: number } | null>(
		null
	);
	const button = useRef<HTMLButtonElement>(null);
	const timers = useRef<ReturnType<typeof setTimeout>[]>([]);

	useEffect(
		() => () => {
			for (const id of timers.current) {
				clearTimeout(id);
			}
		},
		[]
	);

	const later = (ms: number, run: () => void) => {
		timers.current.push(setTimeout(run, ms));
	};

	const start = async () => {
		if (phase !== "idle") {
			return;
		}
		// Hold the size the label gave it, so the fold has a width to leave.
		const box = button.current;
		setSize(box ? { height: box.offsetHeight, width: box.offsetWidth } : null);
		setPercent(0);
		setPhase("working");
		let last = 0;
		const report = (value: number) => {
			const next = Math.round(Math.min(1, Math.max(0, value)) * 100);
			// Progress only goes forward.
			if (next > last) {
				last = next;
				setPercent(next);
			}
		};
		try {
			await onDownload(report);
		} catch (error) {
			setPhase("idle");
			setPercent(0);
			setSize(null);
			onError?.(error);
			return;
		}
		report(1);
		later(SWEEP_MS, () => {
			playSound("item-paper");
			setPhase("done");
			later(DONE_MS, () => {
				setPhase("idle");
				setPercent(0);
				onDone?.();
				// Let go of the held size once it has opened back out.
				later(SWEEP_MS, () => setSize(null));
			});
		});
	};

	const done = phase === "done";
	const held = fold && size;
	const style = {
		"--dl-p": percent / 100,
		...(held ? { width: done ? size.height : size.width } : {}),
	} as CSSProperties;

	const content = (onFill: boolean) => (
		<span aria-hidden={onFill || undefined} className="dl-btn__content">
			<span className={markClassName ?? "dl-btn__mark"}>
				<Arrow />
			</span>
			{phase === "working" ? (
				<span className="dl-btn__percent">{percent}%</span>
			) : (
				label
			)}
		</span>
	);

	return (
		<>
			<button
				aria-busy={phase === "working" || undefined}
				aria-label={done ? "Downloaded" : name}
				className={`dl-btn ${className ?? ""}`}
				data-fold={fold || undefined}
				data-phase={phase}
				data-slot={slot}
				onClick={start}
				ref={button}
				role={role}
				style={style}
				title={name}
				type="button"
			>
				{content(false)}
				{/* The fill, clipped to the progress, with the light copy on it. */}
				<span aria-hidden="true" className="dl-btn__fill">
					{content(true)}
				</span>
				{done ? (
					<svg
						aria-hidden="true"
						className="dl-btn__check"
						fill="none"
						stroke="currentColor"
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2.75}
						viewBox="0 0 24 24"
					>
						<path d="M4.5 12.5l5 5L19.5 7" pathLength={1} />
					</svg>
				) : null}
				{phase === "working" ? (
					<span
						aria-label="Download progress"
						aria-valuemax={100}
						aria-valuemin={0}
						aria-valuenow={percent}
						className="sr-only"
						role="progressbar"
					/>
				) : null}
			</button>
			<span aria-live="polite" className="sr-only">
				{done ? "Downloaded" : ""}
			</span>
		</>
	);
}
