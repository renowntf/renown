// Share cards: the picture a link shows on Discord, X, Reddit, Steam chat and
// iMessage. One TF2-style card for every page, 1200 x 630: a timber wall lit
// from the top, a RED band down the left, the kicker in TF2 Secondary, the
// title in TF2 Build, up to four stat plates, and the renown.tf wordmark in
// Australium. Pages pass words and numbers; the look stays one.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { formatRunTime } from "@renown/game-data";
import { ImageResponse } from "next/og";

import { SITE_URL } from "./site";

export const OG_SIZE = { height: 630, width: 1200 } as const;
export const OG_CONTENT_TYPE = "image/png";

const INK = "#2a2725";
const CREAM = "#ebe2ca";
const RED = "#b8383b";
const RED_DARK = "#7e2527";
const GOLD = "#e7b53b";
const ORANGE = "#e8853d";
const MUTED = "#b9ae99";

/** A file from public/, read from disk, or fetched from the site when the
 *  server runs without public/ beside it. Null when neither works. */
async function publicFile(path: string): Promise<ArrayBuffer | null> {
	try {
		const buffer = await readFile(join(process.cwd(), "public", path));
		return buffer.buffer.slice(
			buffer.byteOffset,
			buffer.byteOffset + buffer.byteLength
		) as ArrayBuffer;
	} catch {
		try {
			const response = await fetch(`${SITE_URL}/${path}`);
			if (!response.ok) {
				return null;
			}
			// A site that answers a missing file with a page would break the
			// whole card, so anything that is not the file asked for is dropped
			// and the card is drawn without it.
			const bytes = await response.arrayBuffer();
			return isExpectedFile(bytes, path) ? bytes : null;
		} catch {
			return null;
		}
	}
}

/** True when the first bytes are those of a PNG, JPEG or font file, whichever
 *  the path asks for. */
function isExpectedFile(bytes: ArrayBuffer, path: string): boolean {
	const head = new Uint8Array(bytes.slice(0, 4));
	const starts = (...signature: number[]) =>
		signature.every((byte, index) => head[index] === byte);
	if (path.endsWith(".png")) {
		return starts(0x89, 0x50, 0x4e, 0x47);
	}
	if (path.endsWith(".jpg") || path.endsWith(".jpeg")) {
		return starts(0xff, 0xd8, 0xff);
	}
	if (path.endsWith(".ttf") || path.endsWith(".otf")) {
		// TrueType, OpenType ("OTTO") or Apple TrueType ("true").
		return (
			starts(0x00, 0x01, 0x00, 0x00) ||
			starts(0x4f, 0x54, 0x54, 0x4f) ||
			starts(0x74, 0x72, 0x75, 0x65)
		);
	}
	return true;
}

function dataUrl(bytes: ArrayBuffer, type: string): string {
	return `data:${type};base64,${Buffer.from(bytes).toString("base64")}`;
}

export interface OgStat {
	label: string;
	value: string;
}

export interface OgRow {
	/** Two letters, shown after the name. */
	country?: string;
	name: string;
	place: number;
	value: string;
}

export interface OgCardInput {
	/** The colour of the band down the left; RED unless a map has its own. */
	accent?: string;
	/** A picture from public/ for the right side, such as a map photo. */
	art?: string;
	/** Small orange line above the title. */
	kicker: string;
	/** One or two short lines under the title. */
	lines?: readonly string[];
	/** A PNG from public/ beside the title, such as a class icon. */
	portrait?: string;
	/** A board's top 10, in two columns, in place of the plates. */
	rows?: readonly OgRow[];
	/** A stamp in the top right corner, such as "World record". */
	stamp?: string;
	/** Up to four plates along the bottom. */
	stats?: readonly OgStat[];
	title: string;
}

const LEADING_SLASH = /^\//;

export async function ogCard(input: OgCardInput): Promise<ImageResponse> {
	const [build, secondary, art] = await Promise.all([
		publicFile("assets/tf2/tf2-build.ttf"),
		publicFile("assets/tf2/tf2-secondary.ttf"),
		publicFile("assets/tf2/background-mvm.png"),
	]);
	// A page's own picture (a map photo) shows brighter than the stock wall.
	const own = input.art
		? await publicFile(input.art.replace(LEADING_SLASH, ""))
		: null;
	const portrait =
		input.portrait?.endsWith(".png") && !input.stamp
			? await publicFile(input.portrait.replace(LEADING_SLASH, ""))
			: null;
	const picture = own ?? art;
	const pictureType = (input.art ?? "").endsWith(".jpg")
		? "image/jpeg"
		: "image/png";
	const fonts = [
		...(build
			? [
					{
						data: build,
						name: "TF2 Build",
						style: "normal" as const,
						weight: 400 as const,
					},
				]
			: []),
		...(secondary
			? [
					{
						data: secondary,
						name: "TF2 Secondary",
						style: "normal" as const,
						weight: 400 as const,
					},
				]
			: []),
	];
	const display = build ? "TF2 Build" : "sans-serif";
	const label = secondary ? "TF2 Secondary" : "sans-serif";
	const stats = (input.stats ?? []).slice(0, 4);
	const rows = (input.rows ?? []).slice(0, 10);
	const titleSize =
		input.title.length > 26 || rows.length > 0
			? 76
			: input.title.length > 16
				? 96
				: 120;
	// A board's rows reach up the right side, so its portrait stays small.
	const portraitSize = rows.length > 0 ? 112 : 190;
	// Four plates only fit beside the wordmark when they are a size smaller.
	const compact = stats.length >= 4;

	return new ImageResponse(
		<div
			style={{
				background:
					"linear-gradient(180deg, #3a332c 0%, #26201c 55%, #171311 100%)",
				color: CREAM,
				display: "flex",
				height: "100%",
				position: "relative",
				width: "100%",
			}}
		>
			{picture ? (
				// biome-ignore lint/performance/noImgElement: rendered to a PNG, not a page
				<img
					alt=""
					height={630}
					src={dataUrl(picture, own ? pictureType : "image/png")}
					style={{
						height: 630,
						objectFit: "cover",
						opacity: own ? 0.62 : 0.38,
						position: "absolute",
						right: 0,
						top: 0,
						width: 760,
					}}
					width={760}
				/>
			) : null}
			{/* The wall darkens toward the words, so they always read. */}
			<div
				style={{
					background:
						"linear-gradient(90deg, #171311 0%, rgba(23,19,17,0.92) 45%, rgba(23,19,17,0.2) 100%)",
					display: "flex",
					height: "100%",
					left: 0,
					position: "absolute",
					top: 0,
					width: "100%",
				}}
			/>
			{/* The RED band down the left edge, with its dark seam. */}
			<div
				style={{
					background:
						input.accent ?? `linear-gradient(180deg, ${RED}, ${RED_DARK})`,
					display: "flex",
					height: "100%",
					width: 28,
				}}
			/>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					height: "100%",
					justifyContent: "space-between",
					padding: "56px 64px 48px 56px",
					position: "relative",
					width: 1172,
				}}
			>
				<div style={{ display: "flex", flexDirection: "column" }}>
					{/* The kicker and the wordmark share the top line, so plates
					    along the bottom can never push the wordmark off the card. */}
					<div
						style={{
							alignItems: "center",
							display: "flex",
							justifyContent: "space-between",
						}}
					>
						<div
							style={{
								color: ORANGE,
								display: "flex",
								fontFamily: label,
								fontSize: 30,
								letterSpacing: 2,
								maxWidth: 780,
								textTransform: "uppercase",
							}}
						>
							{input.kicker}
						</div>
						<div
							style={{
								color: GOLD,
								display: "flex",
								fontFamily: display,
								fontSize: 36,
								textShadow: "0 4px 0 rgba(0,0,0,0.6)",
								textTransform: "uppercase",
							}}
						>
							renown.tf
						</div>
					</div>
					<div
						style={{
							display: "flex",
							fontFamily: display,
							fontSize: titleSize,
							lineHeight: 0.95,
							marginTop: 12,
							// Leave the stamp its corner.
							maxWidth: input.stamp || portrait ? 760 : 1000,
							textShadow: "0 5px 0 rgba(0,0,0,0.55)",
							textTransform: "uppercase",
						}}
					>
						{input.title}
					</div>
					{(input.lines ?? []).slice(0, 2).map((line) => (
						<div
							key={line}
							style={{
								color: MUTED,
								display: "flex",
								fontSize: 30,
								marginTop: 14,
								maxWidth: portrait ? 760 : 900,
							}}
						>
							{line}
						</div>
					))}
				</div>

				{rows.length > 0 ? <OgRows display={display} rows={rows} /> : null}
				<div style={{ alignItems: "flex-end", display: "flex" }}>
					<div style={{ display: "flex", gap: compact ? 12 : 16 }}>
						{stats.map((stat) => (
							<div
								key={stat.label}
								style={{
									background:
										"linear-gradient(180deg, #f1e8d0, #c5bba5 55%, #9a9080)",
									borderRadius: 6,
									boxShadow: "0 5px 0 rgba(0,0,0,0.5)",
									color: INK,
									display: "flex",
									flexDirection: "column",
									padding: compact ? "10px 14px 8px" : "12px 20px 10px",
								}}
							>
								<div
									style={{
										display: "flex",
										fontFamily: display,
										fontSize: compact ? 34 : 46,
										lineHeight: 1,
									}}
								>
									{stat.value}
								</div>
								<div
									style={{
										color: "#5d554a",
										display: "flex",
										fontFamily: label,
										fontSize: 18,
										marginTop: 4,
										textTransform: "uppercase",
									}}
								>
									{stat.label}
								</div>
							</div>
						))}
					</div>
				</div>
			</div>
			{portrait ? (
				// biome-ignore lint/performance/noImgElement: rendered to a PNG, not a page
				<img
					alt=""
					height={portraitSize}
					src={dataUrl(portrait, "image/png")}
					style={{
						height: portraitSize,
						objectFit: "contain",
						position: "absolute",
						right: 64,
						top: 104,
						width: portraitSize,
					}}
					width={portraitSize}
				/>
			) : null}
			{input.stamp ? (
				<div
					style={{
						border: `5px solid ${GOLD}`,
						borderRadius: 8,
						color: GOLD,
						display: "flex",
						fontFamily: display,
						fontSize: 34,
						padding: "6px 16px 2px",
						position: "absolute",
						right: 64,
						textTransform: "uppercase",
						// Below the wordmark in the top right corner.
						top: 120,
						transform: "rotate(8deg)",
					}}
				>
					{input.stamp}
				</div>
			) : null}
		</div>,
		{ ...OG_SIZE, fonts: fonts.length > 0 ? fonts : undefined }
	);
}

/** A board's rows: two columns of five, the podium in gold. */
function OgRows({
	display,
	rows,
}: {
	display: string;
	rows: readonly OgRow[];
}) {
	const columns = [rows.slice(0, 5), rows.slice(5, 10)].filter(
		(column) => column.length > 0
	);
	return (
		<div style={{ display: "flex", gap: 28 }}>
			{columns.map((column) => (
				<div
					key={column[0]?.place}
					style={{
						display: "flex",
						flexDirection: "column",
						gap: 8,
						width: 520,
					}}
				>
					{column.map((row) => (
						<div
							key={row.place}
							style={{
								alignItems: "center",
								background: "rgba(23,19,17,0.72)",
								borderLeft: `6px solid ${row.place <= 3 ? GOLD : RED}`,
								display: "flex",
								fontSize: 28,
								height: 50,
								padding: "0 16px",
							}}
						>
							<div
								style={{
									color: row.place <= 3 ? GOLD : MUTED,
									display: "flex",
									fontFamily: display,
									width: 52,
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
									<span style={{ color: MUTED, marginLeft: 10 }}>
										{row.country}
									</span>
								) : null}
							</div>
							<div
								style={{ color: GOLD, display: "flex", fontFamily: display }}
							>
								{row.value}
							</div>
						</div>
					))}
				</div>
			))}
		</div>
	);
}

/** A run time as the site writes it, "12:34.567". */
export function ogTime(ms: number): string {
	return formatRunTime(ms);
}

export function ogOrdinal(value: number): string {
	const tens = value % 100;
	if (tens >= 11 && tens <= 13) {
		return `${value}th`;
	}
	return `${value}${["th", "st", "nd", "rd"][value % 10] ?? "th"}`;
}
