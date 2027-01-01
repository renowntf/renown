// The share picture of a merc's profile (#289): their Renown ID card on the
// lobby's timber wall, with their place beside it. The same card as the page
// shows (components/id-card/id-card.tsx), drawn with what Satori can draw:
// every box with more than one child is a flex box, sizes are pixels.

import type { MemberCard, MemberCardFinish } from "@renown/game-data";
import {
	memberCardFinish,
	memberNumberText,
	memberPlaceText,
	memberSinceText,
} from "@renown/game-data";

import {
	DEFAULT_ART,
	MARK,
	OG_SIZE,
	OgBackdrop,
	picture,
	publicFile,
} from "./og";
import { type CardDrawing, drawnCard } from "./og-draw";
import {
	CREAM,
	INK,
	type OgFonts,
	OgMasthead,
	PAPER,
	PAPER_LOW,
	RED_DARK,
} from "./og-parts";

interface Metal {
	cut: string;
	metal: string;
	shade: string;
	shine: string;
	stamp: string;
	word: string;
}

/** The three finishes, as in styles/id-card.css. */
const METALS: Record<MemberCardFinish, Metal> = {
	gold: {
		cut: "#5b3507",
		metal: "#dca63a",
		shade: "#8b5a16",
		shine: "#fff0b8",
		stamp: "#f3cd6d",
		word: "#3f2608",
	},
	silver: {
		cut: "#3c3d3c",
		metal: "#b7b8b1",
		shade: "#6c6e6b",
		shine: "#fbfaf4",
		stamp: "#dcdcd4",
		word: "#2c2b29",
	},
	steel: {
		cut: "#171714",
		metal: "#66665f",
		shade: "#33332f",
		shine: "#a3a29b",
		stamp: "#94938a",
		word: "#f3ead3",
	},
};

const CARD = { height: 484, width: 780 };
const RIVET = 22;
/** Longer names are cut, so that the title keeps its place. */
const NAME_MOST = 22;

/** A name that fits the label. */
export function ogCardName(name: string): string {
	const letters = [...name];
	return letters.length > NAME_MOST
		? `${letters.slice(0, NAME_MOST - 1).join("")}...`
		: name;
}

function Rivet({
	left,
	metal,
	top,
}: {
	left: number;
	metal: Metal;
	top: number;
}) {
	return (
		<div
			style={{
				backgroundImage: `linear-gradient(150deg, ${metal.shine} 0%, ${metal.metal} 50%, ${metal.shade} 100%)`,
				border: "2px solid rgba(0,0,0,0.45)",
				borderRadius: RIVET,
				display: "flex",
				height: RIVET,
				left,
				position: "absolute",
				top,
				width: RIVET,
			}}
		/>
	);
}

/** The number, raised from the metal: a lit edge, a cut edge and its face. */
function Stamp({
	fonts,
	metal,
	text,
}: {
	fonts: OgFonts;
	metal: Metal;
	text: string;
}) {
	const fontSize = [0, 0, 0, 0, 200, 176, 144][text.length] ?? 120;
	const layers = [
		{ color: metal.shine, left: -3, top: -4 },
		{ color: metal.cut, left: 5, top: 8 },
		{ color: metal.stamp, left: 0, top: 0 },
	];
	return (
		<div
			style={{
				backgroundImage: `linear-gradient(200deg, ${metal.shade} 0%, ${metal.metal} 90%)`,
				border: "3px solid rgba(0,0,0,0.3)",
				borderRadius: 12,
				display: "flex",
				height: 230,
				position: "relative",
				width: 676,
			}}
		>
			{layers.map((layer) => (
				<div
					key={layer.color}
					style={{
						alignItems: "center",
						color: layer.color,
						display: "flex",
						fontFamily: fonts.display,
						fontSize,
						height: 224,
						justifyContent: "center",
						left: layer.left,
						lineHeight: 1,
						position: "absolute",
						top: layer.top,
						width: 670,
					}}
				>
					{text}
				</div>
			))}
		</div>
	);
}

function Plate({
	card,
	fonts,
	mark,
}: {
	card: MemberCard;
	fonts: OgFonts;
	mark: string | null;
}) {
	const metal = METALS[memberCardFinish(card.number)];
	const name = ogCardName(card.name);
	const right = CARD.width - 40 - RIVET - 12;
	const foot = CARD.height - 40 - RIVET - 12;
	return (
		<div
			style={{
				backgroundImage:
					"linear-gradient(170deg, #7a5230 0%, #4b2f1a 45%, #2b190d 100%)",
				borderRadius: 28,
				boxShadow: "0 24px 50px rgba(0,0,0,0.6)",
				display: "flex",
				height: CARD.height,
				left: 48,
				padding: 20,
				position: "absolute",
				top: 110,
				transform: "rotate(-2deg)",
				width: CARD.width,
			}}
		>
			<div
				style={{
					alignItems: "center",
					backgroundImage: `linear-gradient(158deg, ${metal.shine} 0%, ${metal.metal} 42%, ${metal.shade} 100%)`,
					border: "3px solid rgba(0,0,0,0.4)",
					borderRadius: 16,
					display: "flex",
					flexDirection: "column",
					height: CARD.height - 40,
					justifyContent: "space-between",
					padding: "20px 0 24px",
					position: "relative",
					width: CARD.width - 40,
				}}
			>
				<Rivet left={9} metal={metal} top={9} />
				<Rivet left={right} metal={metal} top={9} />
				<Rivet left={9} metal={metal} top={foot} />
				<Rivet left={right} metal={metal} top={foot} />
				<div
					style={{
						alignItems: "center",
						color: metal.word,
						display: "flex",
						fontFamily: fonts.display,
						fontSize: 40,
						gap: 12,
						lineHeight: 1,
						width: 660,
					}}
				>
					{mark ? (
						// biome-ignore lint/performance/noImgElement: rendered to a PNG, not a page
						<img alt="" height={54} src={mark} width={54} />
					) : null}
					RENOWN.TF
				</div>
				<Stamp
					fonts={fonts}
					metal={metal}
					text={memberNumberText(card.number)}
				/>
				<div
					style={{
						alignItems: "center",
						backgroundImage: `linear-gradient(180deg, ${PAPER} 0%, ${PAPER_LOW} 100%)`,
						borderRadius: 6,
						display: "flex",
						height: 76,
						justifyContent: "space-between",
						padding: "4px 22px 0",
						width: 660,
					}}
				>
					<div
						style={{
							color: INK,
							display: "flex",
							fontFamily: fonts.display,
							fontSize: name.length > 14 ? 32 : 44,
						}}
					>
						{name}
					</div>
					<div
						style={{
							color: RED_DARK,
							display: "flex",
							fontFamily: fonts.label,
							fontSize: card.role.length > 16 ? 22 : 28,
							textTransform: "uppercase",
						}}
					>
						{card.role}
					</div>
				</div>
			</div>
		</div>
	);
}

export function ogMemberCard(card: MemberCard): Promise<Response> {
	return drawnCard(`member ${JSON.stringify(card)}`, () => cardDrawing(card));
}

async function cardDrawing(card: MemberCard): Promise<CardDrawing> {
	const [build, secondary, mark, backdrop] = await Promise.all([
		publicFile("assets/tf2/tf2-build.ttf"),
		publicFile("assets/tf2/tf2-secondary.ttf"),
		picture(MARK),
		picture(DEFAULT_ART),
	]);
	const loaded = [
		...(build ? [{ data: build, name: "TF2 Build" }] : []),
		...(secondary ? [{ data: secondary, name: "TF2 Secondary" }] : []),
	];
	const fonts = {
		display: build ? "TF2 Build" : "sans-serif",
		label: secondary ? "TF2 Secondary" : "sans-serif",
	};
	return {
		options: { ...OG_SIZE, fonts: loaded.length > 0 ? loaded : undefined },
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
				<OgBackdrop backdrop={backdrop} board />
				<OgMasthead fonts={fonts} mark={mark?.src ?? null} />
				<Plate card={card} fonts={fonts} mark={mark?.src ?? null} />
				<div
					style={{
						color: CREAM,
						display: "flex",
						flexDirection: "column",
						fontFamily: fonts.label,
						fontSize: 30,
						gap: 14,
						height: 484,
						justifyContent: "center",
						left: 876,
						lineHeight: 1.15,
						position: "absolute",
						top: 110,
						width: 290,
					}}
				>
					<div
						style={{
							display: "flex",
							fontFamily: fonts.display,
							fontSize: 50,
							lineHeight: 1,
							textTransform: "uppercase",
						}}
					>
						Renown player
					</div>
					<div style={{ display: "flex" }}>{memberPlaceText(card)}</div>
					<div style={{ display: "flex", flexDirection: "column" }}>
						<div style={{ display: "flex" }}>First sign-in</div>
						<div style={{ display: "flex" }}>{memberSinceText(card)}</div>
					</div>
				</div>
			</div>
		),
	};
}
