"use client";

import { MoveHorizontal } from "lucide-react";
import { type CSSProperties, useEffect, useId, useRef, useState } from "react";

type RenderState =
	| { status: "loading" }
	| { status: "ready"; svg: string; width: number }
	| { status: "error" };

// Mermaid keeps global configuration, so renders must not interleave when a
// page holds several diagrams.
let queue: Promise<unknown> = Promise.resolve();
function exclusive<T>(task: () => Promise<T>): Promise<T> {
	const run = queue.then(task, task);
	queue = run.catch(() => undefined);
	return run;
}

/** A renown.tf token from tokens.css, read at draw time. */
function token(name: string, fallback: string): string {
	if (typeof document === "undefined") {
		return fallback;
	}
	const value = getComputedStyle(document.documentElement)
		.getPropertyValue(name)
		.trim();
	return value || fallback;
}

/**
 * Mermaid's "base" theme in the field manual's colours: tan type on timber
 * panels, no outlines (a node is told apart by its fill), the sentence face
 * of the page itself. The docs are dark only, like renown.tf.
 */
function themeVariables() {
	const panel = token("--rn-panel", "#3a332c");
	const deep = token("--rn-panel-deep", "#1e1a17");
	const wall = token("--rn-wall", "#26201c");
	const cream = token("--rn-cream", "#ebe2ca");
	const muted = token("--rn-muted", "#b9ae99");
	return {
		background: "transparent",
		clusterBkg: wall,
		clusterBorder: wall,
		darkMode: true,
		edgeLabelBackground: deep,
		fontFamily: getComputedStyle(document.body).fontFamily,
		fontSize: "14px",
		lineColor: token("--rn-tan-dark", "#9a9080"),
		mainBkg: panel,
		nodeBorder: panel,
		nodeTextColor: cream,
		primaryBorderColor: panel,
		primaryColor: panel,
		primaryTextColor: cream,
		secondaryBorderColor: wall,
		secondaryColor: wall,
		secondaryTextColor: cream,
		tertiaryBorderColor: deep,
		tertiaryColor: deep,
		tertiaryTextColor: muted,
		textColor: cream,
		titleColor: cream,
	};
}

const VIEW_BOX = /viewBox="[-\d.]+ [-\d.]+ ([\d.]+) /;

/** The width Mermaid drew at, from the svg's viewBox. */
function naturalWidth(svg: string): number {
	const box = VIEW_BOX.exec(svg);
	return box ? Math.ceil(Number(box[1])) : 0;
}

/**
 * Renders a Mermaid diagram. Write a ```mermaid code block in MDX (the
 * remarkMdxMermaid plugin turns it into this component) or use
 * `<Mermaid chart="..." />` directly. The mermaid library is only downloaded
 * on pages that render a diagram.
 *
 * On a desk the diagram fits the column. On a phone a wide one keeps its
 * size and scrolls sideways, with a "Swipe sideways" hint shown only then.
 */
export function Mermaid({ chart }: { chart: string }) {
	const id = useId().replace(/[^a-zA-Z0-9]/g, "");
	const [state, setState] = useState<RenderState>({ status: "loading" });
	const frame = useRef<HTMLDivElement>(null);
	const [wide, setWide] = useState(false);

	useEffect(() => {
		let cancelled = false;
		setState({ status: "loading" });

		exclusive(async () => {
			const { default: mermaid } = await import("mermaid");
			mermaid.initialize({
				flowchart: { padding: 14, wrappingWidth: 280 },
				fontFamily: getComputedStyle(document.body).fontFamily,
				securityLevel: "strict",
				startOnLoad: false,
				theme: "base",
				themeVariables: themeVariables(),
			});
			return mermaid.render(`mermaid-${id}`, chart.replaceAll("\\n", "\n"));
		})
			.then(({ svg }) => {
				if (!cancelled) {
					setState({ status: "ready", svg, width: naturalWidth(svg) });
				}
			})
			.catch(() => {
				if (!cancelled) {
					setState({ status: "error" });
				}
			});

		return () => {
			cancelled = true;
		};
	}, [chart, id]);

	// The hint shows only while the diagram is wider than its frame.
	useEffect(() => {
		const element = frame.current;
		if (state.status !== "ready" || element === null) {
			return;
		}
		const measure = () =>
			setWide(element.scrollWidth > element.clientWidth + 1);
		measure();
		// A flowchart starts in the middle, so open on its centre line.
		element.scrollLeft = (element.scrollWidth - element.clientWidth) / 2;
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [state]);

	if (state.status === "ready") {
		return (
			<figure className="not-prose my-6 rounded-[var(--rn-r-surface)] bg-[var(--rn-panel-deep)] shadow-[var(--rn-inset-shine)]">
				<div
					className="max-sm:[&_svg]:!max-w-none overflow-x-auto overscroll-x-contain p-4 [&_svg]:mx-auto [&_svg]:h-auto max-sm:[&_svg]:w-[var(--diagram-w)] sm:[&_svg]:max-w-full"
					// biome-ignore lint/security/noDangerouslySetInnerHtml: Mermaid output rendered with securityLevel "strict"
					dangerouslySetInnerHTML={{ __html: state.svg }}
					ref={frame}
					style={{ "--diagram-w": `${state.width}px` } as CSSProperties}
				/>
				{wide ? (
					<figcaption className="flex items-center justify-center gap-2 pb-3 text-[var(--rn-muted)] text-xs sm:hidden">
						<MoveHorizontal aria-hidden="true" className="size-4" />
						Swipe sideways
					</figcaption>
				) : null}
			</figure>
		);
	}

	if (state.status === "error") {
		return (
			<div className="my-6">
				<p className="mb-2 text-fd-muted-foreground text-sm" role="alert">
					This diagram could not be drawn. Its source is shown below.
				</p>
				<pre className="overflow-x-auto rounded-xl bg-fd-secondary/50 p-4 text-sm">
					<code>{chart}</code>
				</pre>
			</div>
		);
	}

	// While it draws: a skeleton block the diagram's size, no words.
	return (
		<div
			aria-busy="true"
			aria-label="Drawing diagram"
			className="my-6 min-h-32 animate-pulse rounded-[var(--rn-r-surface)] bg-[var(--rn-panel-deep)] motion-reduce:animate-none"
			role="status"
		/>
	);
}
