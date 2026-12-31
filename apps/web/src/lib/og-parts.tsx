// The pieces of a share card (og.tsx), drawn the way the site draws its own
// screens: the dark timber masthead with the Rosette and RENOWN.TF, a cream
// paper sheet with a torn edge like the lobby's mission card, its label tag,
// stat chips and a board's rows. Rendered to a PNG by Satori, so every box
// with more than one child is a flex box and nothing here is a page.

import type { ReactNode } from "react";

import { readableOn } from "./og-words";

export const INK = "#2b2420";
export const PAPER = "#f2e9d2";
export const PAPER_LOW = "#e6dbbe";
export const CHIP = "#dccfae";
export const RED = "#b8383b";
export const RED_DARK = "#7e2527";
export const GOLD = "#e7b53b";
export const ORANGE = "#e8853d";
export const CREAM = "#f3ead3";
export const SOFT_INK = "#5e5244";
export const LABEL_INK = "#76695a";

export interface OgFonts {
	display: string;
	label: string;
}

/** The top bar: the round Rosette and the wordmark, as the site's header. */
export function OgMasthead({
	fonts,
	mark,
}: {
	fonts: OgFonts;
	mark: string | null;
}) {
	return (
		<div
			style={{
				alignItems: "center",
				backgroundImage: "linear-gradient(180deg, #45311f 0%, #22170f 100%)",
				boxShadow: "0 8px 22px rgba(0,0,0,0.5)",
				display: "flex",
				gap: 16,
				height: 76,
				left: 0,
				padding: "0 56px",
				position: "absolute",
				top: 0,
				width: 1200,
			}}
		>
			{mark ? (
				// biome-ignore lint/performance/noImgElement: rendered to a PNG, not a page
				<img alt="" height={50} src={mark} width={50} />
			) : null}
			<div
				style={{
					color: CREAM,
					display: "flex",
					fontFamily: fonts.display,
					fontSize: 40,
					letterSpacing: 1,
					textShadow: "0 3px 0 rgba(0,0,0,0.55)",
				}}
			>
				RENOWN
				<span style={{ color: ORANGE }}>.TF</span>
			</div>
		</div>
	);
}

/** The sheet's label, a slanted tag like "The Renown Major Update". */
export function OgTag({
	background,
	children,
	fonts,
}: {
	background: string;
	children: ReactNode;
	fonts: OgFonts;
}) {
	return (
		<div style={{ display: "flex" }}>
			<div
				style={{
					background,
					borderRadius: 4,
					boxShadow: "0 3px 0 rgba(0,0,0,0.25)",
					color: readableOn(background, CREAM, INK),
					display: "flex",
					fontFamily: fonts.display,
					fontSize: 24,
					letterSpacing: 1,
					padding: "7px 16px 4px",
					textTransform: "uppercase",
					transform: "rotate(-2deg)",
				}}
			>
				{children}
			</div>
		</div>
	);
}

/** The torn bottom edge of a sheet: a row of teeth in the paper's colour. */
export function OgTornEdge({ width }: { width: number }) {
	const tooth = 18;
	const count = Math.ceil(width / tooth);
	let points = "0,0";
	for (let index = 0; index < count; index += 1) {
		const x = index * tooth;
		points += ` ${x + tooth / 2},12 ${x + tooth},0`;
	}
	return (
		<svg
			aria-hidden="true"
			height={12}
			style={{ display: "flex" }}
			viewBox={`0 0 ${width} 12`}
			width={width}
		>
			<polygon fill={PAPER_LOW} points={points} />
		</svg>
	);
}

const STAR = "★";

/** The star the Discord cards count in. TF2's fonts have no star glyph, so
 *  it is drawn. */
function OgStar({ size }: { size: number }) {
	return (
		<svg
			aria-label="star"
			height={size}
			role="img"
			style={{ marginLeft: 6, marginTop: -2 }}
			viewBox="0 0 24 24"
			width={size}
		>
			<path
				d="M12 1.8l3.1 6.6 7.2.9-5.3 5 1.4 7.1L12 17.9l-6.4 3.5 1.4-7.1-5.3-5 7.2-.9z"
				fill={GOLD}
				stroke="#9a6d12"
				strokeWidth={1.4}
			/>
		</svg>
	);
}

/** One stat on the sheet: the number big, its name small under it. */
export function OgChip({
	compact,
	fonts,
	label,
	value,
}: {
	compact: boolean;
	fonts: OgFonts;
	label: string;
	value: string;
}) {
	return (
		<div
			style={{
				background: CHIP,
				borderRadius: 6,
				boxShadow: "inset 0 -3px 0 rgba(0,0,0,0.08)",
				display: "flex",
				flexDirection: "column",
				padding: compact ? "10px 14px 8px" : "12px 18px 9px",
			}}
		>
			<div
				style={{
					alignItems: "center",
					color: INK,
					display: "flex",
					fontFamily: fonts.display,
					fontSize: compact ? 32 : 40,
					lineHeight: 1,
				}}
			>
				{value.replace(STAR, "").trim()}
				{value.includes(STAR) ? <OgStar size={compact ? 26 : 32} /> : null}
			</div>
			<div
				style={{
					color: LABEL_INK,
					display: "flex",
					fontFamily: fonts.label,
					fontSize: 17,
					letterSpacing: 1,
					marginTop: 5,
					textTransform: "uppercase",
				}}
			>
				{label}
			</div>
		</div>
	);
}

/** A rubber stamp, such as "World record": small in a board sheet's corner,
 *  or big on a cream label pinned to the photo beside the sheet. */
export function OgStamp({
	big,
	fonts,
	text,
	top,
}: {
	big: boolean;
	fonts: OgFonts;
	text: string;
	top: number;
}) {
	return (
		<div
			style={{
				background: big ? PAPER : "transparent",
				border: `${big ? 6 : 4}px solid ${RED}`,
				borderRadius: 10,
				boxShadow: big ? "0 14px 30px rgba(0,0,0,0.5)" : "none",
				color: RED,
				display: "flex",
				fontFamily: fonts.display,
				fontSize: big ? 46 : 30,
				opacity: big ? 1 : 0.88,
				padding: big ? "12px 24px 6px" : "6px 14px 2px",
				position: "absolute",
				right: big ? 80 : 26,
				textTransform: "uppercase",
				top,
				transform: big ? "rotate(6deg)" : "rotate(7deg)",
			}}
		>
			{text}
		</div>
	);
}

export interface OgBoardRow {
	country?: string;
	name: string;
	place: number;
	value: string;
}

const PODIUM = ["#e7b53b", "#c9cdd2", "#c98a4f"];

/** A board's rows on the sheet: two columns of five, the podium in metal. */
export function OgRows({
	fonts,
	rows,
}: {
	fonts: OgFonts;
	rows: readonly OgBoardRow[];
}) {
	const columns = [rows.slice(0, 5), rows.slice(5, 10)].filter(
		(column) => column.length > 0
	);
	return (
		<div style={{ display: "flex", gap: 24, marginTop: 22 }}>
			{columns.map((column) => (
				<div
					key={column[0]?.place}
					style={{
						display: "flex",
						flexDirection: "column",
						gap: 6,
						width: 488,
					}}
				>
					{column.map((row) => (
						<div
							key={row.place}
							style={{
								alignItems: "center",
								background:
									row.place % 2 === 1 ? "rgba(94,82,68,0.1)" : "transparent",
								borderRadius: 6,
								color: INK,
								display: "flex",
								fontFamily: fonts.label,
								fontSize: 26,
								height: 46,
								padding: "0 14px 0 8px",
							}}
						>
							<div
								style={{
									alignItems: "center",
									background: PODIUM[row.place - 1] ?? "transparent",
									borderRadius: 17,
									color: row.place <= 3 ? INK : SOFT_INK,
									display: "flex",
									fontFamily: fonts.display,
									fontSize: 22,
									height: 34,
									justifyContent: "center",
									marginRight: 14,
									paddingTop: 3,
									width: 34,
								}}
							>
								{row.place}
							</div>
							<div
								style={{
									display: "flex",
									flexGrow: 1,
									overflow: "hidden",
									whiteSpace: "nowrap",
								}}
							>
								{row.name}
								{row.country ? (
									<span style={{ color: LABEL_INK, marginLeft: 10 }}>
										{row.country}
									</span>
								) : null}
							</div>
							<div
								style={{
									alignItems: "center",
									color: INK,
									display: "flex",
									fontFamily: fonts.display,
									fontSize: 24,
								}}
							>
								{row.value.replace(STAR, "").trim()}
								{row.value.includes(STAR) ? <OgStar size={22} /> : null}
							</div>
						</div>
					))}
				</div>
			))}
		</div>
	);
}
