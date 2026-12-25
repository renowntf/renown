// The drawn parts of an avatar frame that CSS alone cannot make: what sits
// behind the frame (Merasmus' ring, the gears, the sun's rays) and what sits on
// it (the holly and its bell, the carved pumpkin). Styles: cosmetics/frames.css
// and cosmetics/pass-looks.css.

import type { FrameId } from "./types";

function ArcaneRing() {
	return (
		<svg aria-hidden="true" className="cos-av__arcane" viewBox="0 0 100 100">
			<circle cx="50" cy="50" r="47" />
			<circle cx="50" cy="50" r="41" />
			<g className="cos-av__runes">
				{Array.from({ length: 12 }, (_, index) => (
					<path
						d="M50 4.5v5M48 7h4"
						// biome-ignore lint/suspicious/noArrayIndexKey: fixed ring
						key={index}
						transform={`rotate(${index * 30} 50 50)`}
					/>
				))}
			</g>
		</svg>
	);
}

/** One cog, 8 teeth, centred on 0,0 with a pitch radius of about 10. */
const COG = Array.from({ length: 8 }, (_, tooth) =>
	[
		[-11, 8.6],
		[-6, 11.8],
		[6, 11.8],
		[11, 8.6],
	].map(([turn = 0, radius = 0]) => {
		const angle = ((tooth * 45 + turn) * Math.PI) / 180;
		return `${(Math.cos(angle) * radius).toFixed(2)} ${(Math.sin(angle) * radius).toFixed(2)}`;
	})
)
	.flat()
	.join("L");

/** Sixteen cogs round the square, each meshing with the next. */
const COGS = Array.from({ length: 16 }, (_, index) => {
	const side = Math.floor(index / 4);
	const along = 8 + (index % 4) * 21;
	const [x, y] = [
		[along, 8],
		[92, along],
		[100 - along, 92],
		[8, 100 - along],
	][side] ?? [0, 0];
	return { id: `${x}-${y}`, odd: index % 2 === 1, x, y };
});

function GearRing() {
	return (
		<svg aria-hidden="true" className="cos-av__gears" viewBox="0 0 100 100">
			{COGS.map(({ id, odd, x, y }) => (
				<g key={id} transform={`translate(${x} ${y})`}>
					<g transform={odd ? "rotate(22.5)" : undefined}>
						<g className="cos-av__cog" data-odd={odd ? "" : undefined}>
							<path d={`M${COG}Z`} />
							<circle r="3" />
						</g>
					</g>
				</g>
			))}
		</svg>
	);
}

function SunRays() {
	return (
		<svg aria-hidden="true" className="cos-av__rays" viewBox="0 0 100 100">
			{Array.from({ length: 16 }, (_, index) => (
				<path
					d={index % 2 ? "M43 20 50 5l7 15z" : "M42 20 50 0l8 20z"}
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed ring
					key={index}
					transform={`rotate(${index * 22.5} 50 50)`}
				/>
			))}
		</svg>
	);
}

const LEAF =
	"M0 0C3-3 4-8 9-8c1-4 6-4 8-7 4 1 7-2 11 0-1 5 0 8-3 11 0 4-4 5-6 7-4 0-8 3-12 1C5 4 2 3 0 0Z";

function HollyAndBell() {
	return (
		<svg aria-hidden="true" className="cos-av__holly" viewBox="0 0 60 60">
			<g className="cos-av__bell">
				<path d="M30 24c7 0 9 6 9 13 0 5 3 6 3 9H18c0-3 3-4 3-9 0-7 2-13 9-13Z" />
				<circle cx="30" cy="48" r="3.4" />
			</g>
			<path className="cos-av__leaf" d={LEAF} transform="translate(30 22)" />
			<path
				className="cos-av__leaf"
				d={LEAF}
				transform="translate(30 22) scale(-1 1)"
			/>
			<g className="cos-av__berries">
				<circle cx="26" cy="22" r="4" />
				<circle cx="34" cy="22" r="4" />
				<circle cx="30" cy="16" r="4" />
			</g>
		</svg>
	);
}

function PumpkinCarving() {
	return (
		<svg aria-hidden="true" className="cos-av__pumpkin" viewBox="0 0 100 100">
			<path
				className="cos-av__stem"
				d="M43 3c0-6 1-10-4-13l9-4c6 4 7 10 8 17Z"
			/>
			<path
				className="cos-av__carved"
				d="M14 2.5h10l-5 6zM76 2.5h10l-5 6zM2.5 26v10l6-5zM2.5 64v10l6-5zM97.5 26v10l-6-5zM97.5 64v10l-6-5zM14 92h9v3h8v-3h9v3h9v-3h9v3h9v-3h9v3h9v-3h2v5H12v-5z"
			/>
		</svg>
	);
}

/** Behind the frame. */
export function FrameBack({ frame }: { frame: FrameId }) {
	switch (frame) {
		case "merasmus":
			return <ArcaneRing />;
		case "gear-train":
			return <GearRing />;
		case "sunburst":
			return <SunRays />;
		default:
			return null;
	}
}

/** On the frame, over the picture's edge. */
export function FrameFront({ frame }: { frame: FrameId }) {
	switch (frame) {
		case "tinsel-holly":
			return <HollyAndBell />;
		case "jack-o-lantern":
			return <PumpkinCarving />;
		default:
			return null;
	}
}
