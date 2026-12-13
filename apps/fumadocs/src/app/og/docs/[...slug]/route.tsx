import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { notFound } from "next/navigation";
import { ImageResponse } from "next/og";

import { getPageImageUrl, isWrittenPage, source } from "@/lib/source";

export const revalidate = false;

/*
 * The share card for a docs page, drawn like renown.tf: Coal Town at night
 * (the in-game photo the update card uses) behind a dark timber wall, the RENOWN.TF wordmark with its orange ".tf", a
 * red kicker tab, and the page title in TF2 Build on a paper plate with a hard
 * drop. No glow, no blur.
 */
const WALL = "#171311";
const PANEL = "#26201c";
const CREAM = "#ebe2ca";
const PAPER = "#f3e9cf";
const INK = "#2a2725";
const INK_SOFT = "#5d554a";
const RED = "#b8383b";
const ORANGE = "#e8853d";
const BROWN = "#3b2618";

const fontDir = join(process.cwd(), "public", "fonts");
const fonts = Promise.all([
	readFile(join(fontDir, "tf2-build.ttf")),
	readFile(join(fontDir, "tf2-secondary.ttf")),
]);
const art = readFile(join(process.cwd(), "public", "art", "season-0.jpg"))
	.then((buffer) => `data:image/jpeg;base64,${buffer.toString("base64")}`)
	.catch(() => null);

function clip(text: string | undefined, max: number): string {
	if (!text) {
		return "";
	}
	return text.length > max ? `${text.slice(0, max - 1).trimEnd()}…` : text;
}

export async function GET(
	_req: Request,
	{ params }: RouteContext<"/og/docs/[...slug]">
) {
	const { slug } = await params;
	const page = source.getPage(slug.slice(0, -1));
	if (!page) {
		notFound();
	}

	const [[build, secondary], backdrop] = await Promise.all([fonts, art]);
	const title = clip(page.data.title, 60);
	const description = clip(page.data.description, 140);
	const kicker = isWrittenPage(page) ? "Field manual" : "API reference";

	return new ImageResponse(
		<div
			style={{
				background: WALL,
				display: "flex",
				height: "100%",
				position: "relative",
				width: "100%",
			}}
		>
			{backdrop ? (
				// biome-ignore lint/performance/noImgElement: ImageResponse only draws plain img.
				<img
					alt=""
					height={630}
					src={backdrop}
					style={{
						height: "100%",
						objectFit: "cover",
						opacity: 0.6,
						position: "absolute",
						width: "100%",
					}}
					width={1200}
				/>
			) : null}
			<div
				style={{
					background:
						"linear-gradient(90deg, #171311 0%, rgba(23,19,17,0.88) 48%, rgba(23,19,17,0.25) 100%)",
					display: "flex",
					height: "100%",
					position: "absolute",
					width: "100%",
				}}
			/>
			<div
				style={{
					display: "flex",
					flexDirection: "column",
					height: "100%",
					justifyContent: "space-between",
					padding: "48px 64px 0",
					position: "relative",
					width: "100%",
				}}
			>
				<div
					style={{
						color: CREAM,
						display: "flex",
						fontFamily: "TF2 Build",
						fontSize: 60,
						textShadow: `4px 4px 0 ${BROWN}, 8px 8px 0 rgba(0,0,0,0.5)`,
						textTransform: "uppercase",
						transform: "rotate(-3deg)",
						transformOrigin: "left bottom",
					}}
				>
					Renown<span style={{ color: ORANGE }}>.tf</span>
				</div>

				<div
					style={{ display: "flex", flexDirection: "column", maxWidth: 880 }}
				>
					<div
						style={{
							alignSelf: "flex-start",
							background: RED,
							borderRadius: "10px 10px 0 0",
							color: CREAM,
							display: "flex",
							fontFamily: "TF2 Secondary",
							fontSize: 26,
							letterSpacing: 2,
							padding: "10px 22px 6px",
							textTransform: "uppercase",
						}}
					>
						{kicker}
					</div>
					<div
						style={{
							background: PAPER,
							borderRadius: 2,
							boxShadow: "0 8px 0 rgba(0,0,0,0.55)",
							display: "flex",
							flexDirection: "column",
							gap: 12,
							padding: "26px 34px 28px",
						}}
					>
						<div
							style={{
								color: INK,
								display: "flex",
								fontFamily: "TF2 Build",
								fontSize: title.length > 30 ? 56 : 70,
								lineHeight: 1.02,
								textTransform: "uppercase",
							}}
						>
							{title}
						</div>
						{description ? (
							<div
								style={{
									color: INK_SOFT,
									display: "flex",
									fontFamily: "TF2 Secondary",
									fontSize: 27,
									lineHeight: 1.3,
								}}
							>
								{description}
							</div>
						) : null}
					</div>
				</div>

				<div
					style={{
						background: PANEL,
						borderTop: `4px solid ${ORANGE}`,
						color: CREAM,
						display: "flex",
						fontFamily: "TF2 Secondary",
						fontSize: 22,
						justifyContent: "space-between",
						letterSpacing: 2,
						margin: "0 -64px",
						padding: "14px 64px",
						textTransform: "uppercase",
					}}
				>
					<span>Co-op Mann vs. Machine</span>
					<span style={{ color: ORANGE }}>Renown field manual</span>
				</div>
			</div>
		</div>,
		{
			fonts: [
				{ data: build, name: "TF2 Build", style: "normal", weight: 400 },
				{
					data: secondary,
					name: "TF2 Secondary",
					style: "normal",
					weight: 400,
				},
			],
			height: 630,
			width: 1200,
		}
	);
}

export function generateStaticParams() {
	return source.getPages().map((page) => ({
		lang: page.locale,
		slug: getPageImageUrl(page).segments,
	}));
}
