// Share cards: the picture a link shows on Discord, X, Reddit, Steam chat and
// iMessage, and the picture the Discord bot posts. One look for all of them,
// 1200 x 630, drawn like the site itself: a map photo, warm and lit, under
// the timber masthead with the Rosette and RENOWN.TF, and a cream paper sheet
// with the page's tag, title, lines and stat chips. A merc or a badge stands
// on the right. Pages pass words, numbers and pictures; the look stays one.

import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { type CardDrawing, drawnCard } from "./og-draw";
import {
	INK,
	OgChip,
	type OgFonts,
	OgMasthead,
	OgRows,
	OgStamp,
	OgTag,
	OgTornEdge,
	PAPER,
	PAPER_LOW,
	RED,
	SOFT_INK,
} from "./og-parts";
import { SITE_URL } from "./site";

export const OG_SIZE = { height: 630, width: 1200 } as const;
export const OG_CONTENT_TYPE = "image/png";

/** The map behind a card that brings no picture of its own. */
export const DEFAULT_ART = "assets/maps/mvm_mannworks.png";
export const MARK = "assets/renown/logo/rosette-round-128.png";

/** A file from public/, read from disk, or fetched from the site when the
 *  server runs without public/ beside it. Null when neither works. */
export async function publicFile(path: string): Promise<ArrayBuffer | null> {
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

const LEADING_SLASH = /^\//;

interface Picture {
	height: number;
	src: string;
	width: number;
}

/** A PNG or JPEG from public/ as a data URL with its size (a JPEG's is not
 *  read and counts as a photo, 16:9), or null when it cannot be read or is a
 *  kind Satori cannot draw (WebP, SVG). */
export async function picture(
	path: string | undefined
): Promise<Picture | null> {
	if (!path) {
		return null;
	}
	const jpeg = path.endsWith(".jpg") || path.endsWith(".jpeg");
	if (!(jpeg || path.endsWith(".png"))) {
		return null;
	}
	const bytes = await publicFile(path.replace(LEADING_SLASH, ""));
	if (!bytes) {
		return null;
	}
	const type = jpeg ? "image/jpeg" : "image/png";
	// A PNG's width and height sit in its header, bytes 16 to 23.
	const header = new DataView(bytes.slice(0, 24));
	return {
		height: jpeg ? 1080 : header.getUint32(20),
		src: `data:${type};base64,${Buffer.from(bytes).toString("base64")}`,
		width: jpeg ? 1920 : header.getUint32(16),
	};
}

/** The size that fits a picture inside a box, keeping its shape. */
function fit(image: Picture, width: number, height: number) {
	const scale = Math.min(width / image.width, height / image.height);
	return {
		height: Math.round(image.height * scale),
		width: Math.round(image.width * scale),
	};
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
	/** The colour of the sheet's tag; RED unless a page has its own. */
	accent?: string;
	/** A picture from public/ behind the card, such as a map photo. */
	art?: string;
	/** A full-height merc cutout (PNG) standing on the right. */
	hero?: string;
	/** The tag above the title. */
	kicker: string;
	/** One or two short lines under the title. */
	lines?: readonly string[];
	/** A PNG from public/ on the right, such as a rank badge or class icon. */
	portrait?: string;
	/** A board's top 10, in two columns, in place of the chips. */
	rows?: readonly OgRow[];
	/** A rubber stamp on the sheet's corner, such as "World record". */
	stamp?: string;
	/** Up to four chips along the sheet's foot. */
	stats?: readonly OgStat[];
	title: string;
}

/** The title's size, so that it fits the sheet in one line where it can and
 *  never more than two: TF2 Build's capitals run about 0.62 of their size. */
function titleSize(title: string, board: boolean): number {
	if (board) {
		return title.length > 22 ? 48 : 60;
	}
	const steps: [number, number][] = [
		[8, 104],
		[12, 80],
		[16, 64],
		[22, 54],
	];
	return steps.find(([most]) => title.length <= most)?.[1] ?? 46;
}

/** The card as a picture, drawn once for the same words (og-draw.ts). */
export function ogCard(input: OgCardInput): Promise<Response> {
	return drawnCard(`card ${JSON.stringify(input)}`, () => cardDrawing(input));
}

async function cardDrawing(input: OgCardInput): Promise<CardDrawing> {
	const board = (input.rows ?? []).length > 0;
	const [build, secondary, mark, backdrop, hero, portrait] = await Promise.all([
		publicFile("assets/tf2/tf2-build.ttf"),
		publicFile("assets/tf2/tf2-secondary.ttf"),
		picture(MARK),
		picture(input.art).then((own) => own ?? picture(DEFAULT_ART)),
		board ? null : picture(input.hero),
		picture(input.portrait),
	]);
	const fonts = [
		...(build ? [{ data: build, name: "TF2 Build" }] : []),
		...(secondary ? [{ data: secondary, name: "TF2 Secondary" }] : []),
	];
	const face = {
		display: build ? "TF2 Build" : "sans-serif",
		label: secondary ? "TF2 Secondary" : "sans-serif",
	};

	return {
		options: { ...OG_SIZE, fonts: fonts.length > 0 ? fonts : undefined },
		tree: (
			<div
				style={{
					background: "#1d140e",
					display: "flex",
					height: "100%",
					position: "relative",
					width: "100%",
				}}
			>
				<OgBackdrop backdrop={backdrop} board={board} />
				{hero ? <OgHero hero={hero} /> : null}
				{portrait && !hero && !board ? (
					<OgPortrait portrait={portrait} />
				) : null}
				<OgMasthead fonts={face} mark={mark?.src ?? null} />
				<OgSheet face={face} input={input} portrait={board ? portrait : null} />
				{!board && input.stamp ? (
					<OgStamp big fonts={face} text={input.stamp} top={466} />
				) : null}
			</div>
		),
	};
}

const FILL = {
	display: "flex",
	height: 630,
	left: 0,
	position: "absolute",
	top: 0,
	width: 1200,
} as const;

/** The map photo, darkened toward the sheet and the foot, with a warm lamp
 *  lighting the right, where the merc stands. */
export function OgBackdrop({
	backdrop,
	board,
}: {
	backdrop: Picture | null;
	board: boolean;
}) {
	return (
		<div style={FILL}>
			{backdrop ? (
				// biome-ignore lint/performance/noImgElement: rendered to a PNG, not a page
				<img
					alt=""
					height={630}
					src={backdrop.src}
					style={{ ...FILL, objectFit: "cover" }}
					width={1200}
				/>
			) : null}
			<div
				style={{
					...FILL,
					backgroundImage: board
						? "linear-gradient(180deg, rgba(29,20,14,0.55), rgba(29,20,14,0.82))"
						: "linear-gradient(90deg, rgba(29,20,14,0.9) 0%, rgba(29,20,14,0.66) 45%, rgba(29,20,14,0.12) 78%, rgba(29,20,14,0.05) 100%)",
				}}
			/>
			<div
				style={{
					...FILL,
					backgroundImage:
						"radial-gradient(circle at 82% 30%, rgba(255,178,98,0.3), rgba(255,178,98,0) 55%)",
				}}
			/>
			<div
				style={{
					...FILL,
					backgroundImage:
						"linear-gradient(180deg, rgba(29,20,14,0) 62%, rgba(29,20,14,0.7) 100%)",
				}}
			/>
		</div>
	);
}

/** The sheet: the lobby's cream paper card, torn along its foot. A board's
 *  sheet spans the card; any other leaves the right side to the merc. */
function OgSheet({
	face,
	input,
	portrait,
}: {
	face: OgFonts;
	input: OgCardInput;
	portrait: Picture | null;
}) {
	const rows = (input.rows ?? []).slice(0, 10);
	const board = rows.length > 0;
	const stats = (input.stats ?? []).slice(0, 4);
	const width = board ? 1104 : 690;
	const corner = board && portrait && !input.stamp ? portrait : null;
	const badge = corner ? fit(corner, 96, 96) : null;
	return (
		<div
			style={{
				display: "flex",
				flexDirection: "column",
				left: 48,
				position: "absolute",
				top: board ? 104 : 118,
				transform: board ? "rotate(0deg)" : "rotate(-1deg)",
				width,
			}}
		>
			<div
				style={{
					backgroundImage: `linear-gradient(180deg, ${PAPER} 0%, ${PAPER_LOW} 100%)`,
					borderRadius: "6px 6px 0 0",
					boxShadow: "0 18px 36px rgba(0,0,0,0.5)",
					display: "flex",
					flexDirection: "column",
					padding: board ? "26px 32px 22px" : "30px 38px 30px",
					position: "relative",
				}}
			>
				<OgTag background={input.accent ?? RED} fonts={face}>
					{input.kicker}
				</OgTag>
				<div
					style={{
						color: INK,
						display: "flex",
						fontFamily: face.display,
						fontSize: titleSize(input.title, board),
						lineHeight: 0.98,
						marginTop: 16,
						// Leave the corner to a board's stamp or badge.
						maxWidth: board ? width - 300 : width - 76,
						textTransform: "uppercase",
					}}
				>
					{input.title}
				</div>
				{(input.lines ?? []).slice(0, 2).map((line) => (
					<div
						key={line}
						style={{
							color: SOFT_INK,
							display: "flex",
							fontFamily: face.label,
							fontSize: board ? 24 : 26,
							lineHeight: 1.25,
							marginTop: 10,
						}}
					>
						{line}
					</div>
				))}
				{board ? <OgRows fonts={face} rows={rows} /> : null}
				{!board && stats.length > 0 ? (
					<div
						style={{
							display: "flex",
							flexWrap: "wrap",
							gap: 12,
							marginTop: 24,
						}}
					>
						{stats.map((stat) => (
							<OgChip
								compact={stats.length >= 4}
								fonts={face}
								key={stat.label}
								label={stat.label}
								value={stat.value}
							/>
						))}
					</div>
				) : null}
				{board && input.stamp ? (
					<OgStamp big={false} fonts={face} text={input.stamp} top={24} />
				) : null}
				{corner && badge ? (
					// biome-ignore lint/performance/noImgElement: rendered to a PNG, not a page
					<img
						alt=""
						height={badge.height}
						src={corner.src}
						style={{ position: "absolute", right: 30, top: 22 }}
						width={badge.width}
					/>
				) : null}
			</div>
			<OgTornEdge width={width} />
		</div>
	);
}

/** A rank badge or class icon on the right, in a warm glow. */
function OgPortrait({ portrait }: { portrait: Picture }) {
	const size = fit(portrait, 270, 270);
	return (
		<div
			style={{
				alignItems: "center",
				backgroundImage:
					"radial-gradient(circle at center, rgba(255,196,120,0.42), rgba(255,196,120,0) 68%)",
				display: "flex",
				height: 400,
				justifyContent: "center",
				position: "absolute",
				right: 50,
				top: 150,
				width: 400,
			}}
		>
			{/* biome-ignore lint/performance/noImgElement: rendered to a PNG, not a page */}
			<img alt="" height={size.height} src={portrait.src} width={size.width} />
		</div>
	);
}

/** A merc cutout standing on the right, boots on a soft ground shadow. */
function OgHero({ hero }: { hero: Picture }) {
	const size = fit(hero, 420, 548);
	return (
		<div
			style={{
				alignItems: "center",
				display: "flex",
				flexDirection: "column",
				height: 558,
				justifyContent: "flex-end",
				position: "absolute",
				right: 50,
				top: 72,
				width: 420,
			}}
		>
			<div
				style={{
					backgroundImage:
						"radial-gradient(ellipse at center, rgba(0,0,0,0.62), rgba(0,0,0,0) 70%)",
					bottom: 0,
					display: "flex",
					height: 48,
					left: 40,
					position: "absolute",
					width: 340,
				}}
			/>
			{/* biome-ignore lint/performance/noImgElement: rendered to a PNG, not a page */}
			<img
				alt=""
				height={size.height}
				src={hero.src}
				style={{ marginBottom: 14 }}
				width={size.width}
			/>
		</div>
	);
}

export function ogOrdinal(value: number): string {
	const tens = value % 100;
	if (tens >= 11 && tens <= 13) {
		return `${value}th`;
	}
	return `${value}${["th", "st", "nd", "rd"][value % 10] ?? "th"}`;
}
