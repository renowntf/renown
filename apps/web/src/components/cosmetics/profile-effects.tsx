"use client";

// Profile effects: a full-card animation over a merc's profile card, like
// Discord's profile effects. All CSS (styles/cosmetics.css): every moving
// part animates only transform and opacity, so the browser's compositor does
// the work. Paused while the card is off screen; a still frame under reduced
// motion.

import { robotHeadStillUrl } from "@renown/game-data";
import { type CSSProperties, useRef } from "react";

import { Balloons } from "../birthday-balloons";
import type { ProfileEffectId } from "./types";
import { useInView } from "./use-motion";

type Vars = CSSProperties & Record<`--${string}`, string | number>;

/** A fixed spread, so the server and the browser draw the same scene. */
function spread(count: number, seed: number): number[] {
	let state = seed;
	return Array.from({ length: count }, () => {
		state = (state * 9301 + 49_297) % 233_280;
		return state / 233_280;
	});
}

/** The robots that march past, by the look of their head. */
const ROBOTS = [
	"scout",
	"soldier",
	"heavy",
	"demo",
	"pyro",
	"medic",
	"sentry_buster",
];

function RobotInvasion() {
	return (
		<>
			{ROBOTS.map((robot, index) => (
				<span
					className="pfx-lane pfx-march"
					key={robot}
					style={
						{
							"--d": `${index * 0.85}s`,
							"--still": `calc(${8 + index * 13}% + 40px)`,
						} as Vars
					}
				>
					{/* biome-ignore lint/performance/noImgElement: tiny sprite */}
					{/* biome-ignore lint/correctness/useImageSize: a fixed size sprite, sized by its CSS class */}
					<img
						alt=""
						className={`pfx-robot${robot === "sentry_buster" ? " pfx-robot--big" : ""}`}
						decoding="async"
						draggable={false}
						src={robotHeadStillUrl(robot)}
					/>
				</span>
			))}
		</>
	);
}

function Falling({
	count,
	image,
	seed,
	kind,
}: {
	count: number;
	image: string;
	seed: number;
	kind: "credit" | "bar";
}) {
	const xs = spread(count, seed);
	const rs = spread(count, seed + 11);
	return (
		<>
			{xs.map((x, index) => (
				<span
					className="pfx-lane pfx-fall"
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed list
					key={index}
					style={
						{
							"--d": `${((index * 0.43) % 3.6).toFixed(2)}s`,
							"--r": `${Math.round((rs[index] ?? 0) * 70 - 35)}deg`,
							"--still-y":
								index % 3 === 0
									? `${Math.round(20 + (rs[index] ?? 0) * 50)}%`
									: "var(--land)",
							"--x": `${Math.round(4 + x * 84)}%`,
						} as Vars
					}
				>
					{/* biome-ignore lint/performance/noImgElement: tiny sprite */}
					{/* biome-ignore lint/correctness/useImageSize: a fixed size sprite, sized by its CSS class */}
					<img
						alt=""
						className={`pfx-drop pfx-drop--${kind}`}
						decoding="async"
						draggable={false}
						src={image}
					/>
				</span>
			))}
		</>
	);
}

function MannCoStamp() {
	return (
		<>
			<span className="pfx-dust" />
			<span className="pfx-stamp">
				<small>Mann Co.</small>
				<b>Approved</b>
			</span>
		</>
	);
}

function UpgradeStation() {
	const xs = spread(16, 5);
	return (
		<>
			<span className="pfx-station" />
			{xs.map((x, index) => (
				<span
					className="pfx-lane pfx-rise"
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed list
					key={index}
					style={
						{
							"--d": `${(-index * 0.37).toFixed(2)}s`,
							"--still-y": `${-Math.round(10 + ((index * 37) % 60))}%`,
							"--t": `${(2 + (index % 4) * 0.35).toFixed(2)}s`,
							"--x": `${Math.round(3 + x * 92)}%`,
						} as Vars
					}
				>
					<i
						className={`pfx-spark${index % 3 === 0 ? " pfx-spark--hot" : ""}`}
					/>
				</span>
			))}
		</>
	);
}

function TankWreck() {
	return (
		<>
			<span className="pfx-lane pfx-tank-lane">
				{/* biome-ignore lint/performance/noImgElement: tiny sprite */}
				{/* biome-ignore lint/correctness/useImageSize: a fixed size sprite, sized by its CSS class */}
				<img
					alt=""
					className="pfx-tank"
					decoding="async"
					draggable={false}
					src={robotHeadStillUrl("tank")}
				/>
			</span>
			<span className="pfx-boom">
				<i />
				<i />
				<i />
				<i />
			</span>
			<span className="pfx-smoke">
				<i />
				<i />
				<i />
			</span>
		</>
	);
}

function SmissmasSnow() {
	const xs = spread(22, 3);
	const presents = ["red", "green", "blu"];
	return (
		<>
			{xs.map((x, index) => (
				<span
					className="pfx-lane pfx-snow"
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed list
					key={index}
					style={
						{
							"--d": `${(-index * 0.61).toFixed(2)}s`,
							"--s": `${3 + (index % 3) * 1.5}px`,
							"--still-y": `${Math.round(((index * 47) % 100) - 5)}%`,
							"--t": `${(6 + (index % 5) * 0.9).toFixed(2)}s`,
							"--x": `${Math.round(x * 98)}%`,
						} as Vars
					}
				>
					<i className="pfx-flake" />
				</span>
			))}
			{presents.map((color, index) => (
				<span
					className="pfx-lane pfx-snow pfx-snow--present"
					key={color}
					style={
						{
							"--d": `${(-index * 3.1).toFixed(2)}s`,
							"--still-y": `${30 + index * 22}%`,
							"--t": "9.5s",
							"--x": `${18 + index * 30}%`,
						} as Vars
					}
				>
					<i className={`pfx-present pfx-present--${color}`} />
				</span>
			))}
		</>
	);
}

function Ghost() {
	return (
		<svg aria-hidden="true" viewBox="0 0 40 48">
			<path
				d="M20 2C9.5 2 4 10 4 20v24l6-5 5 5 5-5 5 5 5-5 6 5V20C36 10 30.5 2 20 2Z"
				fill="#e9efe6"
				stroke="#2a2725"
				strokeWidth="2.5"
			/>
			<ellipse cx="14" cy="20" fill="#2a2725" rx="3" ry="4.2" />
			<ellipse cx="26" cy="20" fill="#2a2725" rx="3" ry="4.2" />
			<ellipse cx="20" cy="31" fill="#2a2725" rx="3.4" ry="2.6" />
		</svg>
	);
}

function ScreamFortressFog() {
	return (
		<>
			<span className="pfx-fog pfx-fog--back" />
			{[0, 1, 2].map((index) => (
				<span
					className="pfx-lane pfx-haunt"
					key={index}
					style={
						{
							"--d": `${(-index * 4.3).toFixed(1)}s`,
							"--still": `calc(${20 + index * 28}% + 30px)`,
							"--y": `${18 + index * 18}%`,
						} as Vars
					}
				>
					<span className="pfx-ghost">
						<Ghost />
					</span>
				</span>
			))}
			<span className="pfx-fog pfx-fog--front" />
		</>
	);
}

/** The robots on the belt, first to last. */
const LINE = ["scout", "pyro", "soldier", "engineer", "medic", "heavy"];

function AssemblyLine() {
	return (
		<>
			<span className="pfx-belt">
				<i />
			</span>
			{LINE.map((robot, index) => (
				<span
					className="pfx-lane pfx-ride"
					key={robot}
					style={
						{
							"--d": `${(-index * 1.5).toFixed(1)}s`,
							"--still": `${6 + index * 13}%`,
						} as Vars
					}
				>
					{/* biome-ignore lint/performance/noImgElement: tiny sprite */}
					{/* biome-ignore lint/correctness/useImageSize: a fixed size sprite, sized by its CSS class */}
					<img
						alt=""
						className="pfx-part"
						decoding="async"
						draggable={false}
						src={robotHeadStillUrl(robot)}
					/>
				</span>
			))}
		</>
	);
}

/** Where each firework opens, its colour, and when it goes up. */
const FIREWORKS = [
	{ color: "#e7b53b", delay: 0, size: 5, x: 24, y: 30 },
	{ color: "#b8383b", delay: 1.1, size: 6, x: 68, y: 24 },
	{ color: "#5885a2", delay: 2.3, size: 4.6, x: 46, y: 40 },
	{ color: "#f6ecd2", delay: 3.2, size: 5.4, x: 84, y: 46 },
	{ color: "#cf7336", delay: 4.1, size: 5, x: 12, y: 52 },
] as const;

function SummerFireworks() {
	return (
		<>
			{FIREWORKS.map(({ color, delay, size, x, y }) => (
				<span
					className="pfx-firework"
					key={x}
					style={
						{
							"--c": color,
							"--d": `${delay}s`,
							"--size": size,
							left: `${x}%`,
							top: `${y}%`,
						} as Vars
					}
				>
					<i className="pfx-rocket" />
					<svg aria-hidden="true" viewBox="-50 -50 100 100">
						{Array.from({ length: 12 }, (_, ray) => (
							<path
								d={ray % 2 ? "M0-14v-18M0-38v-3" : "M0-18v-24M0-47v-1"}
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed ring
								key={ray}
								transform={`rotate(${ray * 30})`}
							/>
						))}
					</svg>
				</span>
			))}
		</>
	);
}

function BirthdayBalloons() {
	const xs = spread(8, 11);
	return (
		<>
			{xs.map((x, index) => (
				<span
					className="pfx-lane pfx-rise"
					// biome-ignore lint/suspicious/noArrayIndexKey: fixed list
					key={index}
					style={
						{
							"--d": `${(-index * 1.1).toFixed(1)}s`,
							"--still-y": `${-Math.round(14 + ((index * 37) % 62))}%`,
							"--t": `${(7.6 + (index % 3) * 0.9).toFixed(1)}s`,
							"--x": `${Math.round(index * 11.5 + x * 7)}%`,
						} as Vars
					}
				>
					<span className="pfx-balloons">
						<Balloons />
					</span>
				</span>
			))}
		</>
	);
}

function Scene({ id }: { id: ProfileEffectId }) {
	switch (id) {
		case "robot-invasion":
			return <RobotInvasion />;
		case "money-rain":
			return (
				<Falling
					count={10}
					image="/assets/tf2/mvm-credits.webp"
					kind="credit"
					seed={17}
				/>
			);
		case "mann-co-stamp":
			return <MannCoStamp />;
		case "upgrade-station":
			return <UpgradeStation />;
		case "tank-wreck":
			return <TankWreck />;
		case "smissmas-snow":
			return <SmissmasSnow />;
		case "scream-fortress-fog":
			return <ScreamFortressFog />;
		case "assembly-line":
			return <AssemblyLine />;
		case "summer-fireworks":
			return <SummerFireworks />;
		case "birthday-balloons":
			return <BirthdayBalloons />;
		case "australium-rain":
			return (
				<Falling
					count={9}
					image="/assets/renown/currency/australium-bar.png"
					kind="bar"
					seed={29}
				/>
			);
		default:
			return null;
	}
}

/** The profile effect over a whole card. */
export function ProfileEffectLayer({ id }: { id: ProfileEffectId }) {
	const ref = useRef<HTMLDivElement>(null);
	const inView = useInView(ref);
	return (
		<div
			aria-hidden="true"
			className={`pfx pfx--${id}`}
			data-paused={inView ? undefined : ""}
			ref={ref}
		>
			<Scene id={id} />
		</div>
	);
}
