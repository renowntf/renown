// A gift-wrapped slice of cake: a small parcel in the paper its sender
// picked (game-data birthday-wraps.ts). RED and BLU paper are dotted with a
// cream ribbon, Mann Co. brown paper is stencilled and tied with string, and
// Australium foil shines under a RED ribbon. Colours: styles/birthday/parcel.css.

import type { CakeWrap } from "@renown/game-data";
import { useId } from "react";

export function Parcel({
	className,
	wrap,
}: {
	className?: string;
	wrap: CakeWrap;
}) {
	const dots = useId();
	// String is thin; ribbon is wide.
	const string = wrap === "mannco";
	const band = string ? 4 : 16;
	return (
		<svg
			aria-hidden="true"
			className={className ? `bd-parcel ${className}` : "bd-parcel"}
			data-wrap={wrap}
			viewBox="0 0 120 120"
		>
			<defs>
				<pattern
					height="14"
					id={dots}
					patternUnits="userSpaceOnUse"
					width="14"
				>
					<circle cx="4" cy="4" r="1.7" />
					<circle cx="11" cy="11" r="1.7" />
				</pattern>
			</defs>
			<ellipse cx="60" cy="110" fill="rgba(0,0,0,.35)" rx="48" ry="6" />
			<rect
				className="bd-parcel__paper"
				height="58"
				rx="4"
				width="88"
				x="16"
				y="50"
			/>
			{wrap === "red" || wrap === "blu" ? (
				<rect
					className="bd-parcel__dots"
					fill={`url(#${dots})`}
					height="58"
					rx="4"
					width="88"
					x="16"
					y="50"
				/>
			) : null}
			{wrap === "mannco" ? (
				// The string hangs in the gap between the two words.
				<g className="bd-parcel__stencil">
					<text textAnchor="end" x="55" y="99">
						MANN
					</text>
					<text x="65" y="99">
						CO.
					</text>
				</g>
			) : null}
			{wrap === "australium" ? (
				<path className="bd-parcel__shine" d="M24 108 58 50h14L38 108Z" />
			) : null}
			{/* The right side sits in shade, and the lid throws one on the box. */}
			<path
				className="bd-parcel__shade"
				d="M84 50h16a4 4 0 0 1 4 4v50a4 4 0 0 1-4 4H84ZM16 54h88v7H16Z"
			/>
			<rect
				className="bd-parcel__ribbon"
				height="58"
				width={band}
				x={60 - band / 2}
				y="50"
			/>
			<rect
				className="bd-parcel__ribbon"
				height={string ? 4 : 12}
				width="88"
				x="16"
				y={string ? 80 : 76}
			/>
			<rect
				className="bd-parcel__lid"
				height="19"
				rx="4"
				width="100"
				x="10"
				y="36"
			/>
			<rect
				className="bd-parcel__ribbon"
				height="19"
				width={band}
				x={60 - band / 2}
				y="36"
			/>
			<g
				className="bd-parcel__bow"
				transform={
					string ? "translate(36 14) scale(.4)" : "translate(27 2) scale(.55)"
				}
			>
				<path d="M60 38C40 6 6 4 8 30s38 16 52 8Z" />
				<path d="M60 38c20-32 54-34 52-8s-38 16-52 8Z" />
				<path
					className="bd-parcel__fold"
					d="M60 38C44 18 22 14 18 28c10 6 28 10 42 10Zm0 0c16-20 38-24 42-10-10 6-28 10-42 10Z"
				/>
				<path d="M52 40 34 68l10-2 6 4 10-28ZM68 40l18 28-10-2-6 4-10-28Z" />
				<circle cx="60" cy="38" r="9" />
			</g>
		</svg>
	);
}
