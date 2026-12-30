"use client";

// The Discord-style profile card of Renown cosmetics (design: the docs page
// cosmetics.mdx). One look, four sizes:
//
// Every size draws the avatar background (the backdrop item) behind the frame.
//
//   row   a list row: still avatar with frame and hat, name in its paint,
//         title, nameplate strip. No unusual effect, so long lists stay fast.
//   chip  the party bar: the same, rounder; the unusual plays on hover.
//   card  banner header, avatar overlapping it with the unusual playing,
//         nameplate, name, title and the hat's item name.
//   hero  the public profile: the card, larger. The profile effect plays
//         over the whole card when `playEffect` is set.
//
// A merc can be their own picture (the "avatar" slot): where `livePicture` is
// set, a card or hero stands him in 3D over the Steam picture (merc-picture.tsx,
// loaded only there). A page sets it on one card at most; everywhere else the
// Steam picture shows.
//
// Moving parts pause off screen and stand still under reduced motion.

import dynamic from "next/dynamic";
import Image from "next/image";
import {
	type CSSProperties,
	type RefObject,
	useEffect,
	useRef,
	useState,
} from "react";

import { optimizedImage } from "@/lib/optimized-image";

import { useNameFit } from "../squad/lineup-name-fit";
import { FrameBack, FrameFront } from "./frame-parts";
import { NameInPaint } from "./name-in-paint";
import { ProfileEffectLayer } from "./profile-effects";
import {
	type CardLook,
	type CardSize,
	type CosmeticQuality,
	type FrameId,
	isLightPaint,
	paintColorOf,
	QUALITY_INK,
	QUALITY_WORDS,
	UNUSUAL_EFFECT_NAMES,
	type UnusualEffectId,
} from "./types";
import { BOX, createUnusual, startTicking } from "./unusual-effects";
import { useInView, useReducedMotion } from "./use-motion";

/** The merc in 3D, his code downloaded with the first card that shows one. */
const MercPicture = dynamic(
	() => import("./merc-picture").then((module) => module.MercPicture),
	{ ssr: false }
);

type Vars = CSSProperties & Record<`--${string}`, string | number>;

const CLASSES = [
	"scout",
	"soldier",
	"pyro",
	"demoman",
	"heavy",
	"engineer",
	"medic",
	"sniper",
	"spy",
] as const;

function hashOf(value: string): number {
	let hash = 2_166_136_261;
	for (let index = 0; index < value.length; index++) {
		hash ^= value.charCodeAt(index);
		hash = Math.imul(hash, 16_777_619);
	}
	return hash >>> 0;
}

function joinClasses(...names: (string | false | null | undefined)[]): string {
	return names.filter(Boolean).join(" ");
}

// Pictures ------------------------------------------------------------------

/** An image that disappears (or swaps to `fallback`) when its file is missing. */
function SafeImage({
	className,
	fallback,
	fallbackClassName,
	src,
	title,
}: {
	className: string;
	fallback?: string;
	fallbackClassName?: string;
	src: string;
	title?: string;
}) {
	const [failed, setFailed] = useState<"none" | "src" | "all">("none");
	const shown = failed === "none" ? src : failed === "src" ? fallback : null;
	if (!shown) {
		return null;
	}
	return (
		// biome-ignore lint/performance/noImgElement: small icons and Steam pictures, any host
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: onError swaps a missing picture; it is not a user interaction
		// biome-ignore lint/correctness/useImageSize: sized by its CSS class; the picture's own size is not known ahead
		<img
			alt=""
			className={
				failed === "src" && fallbackClassName ? fallbackClassName : className
			}
			decoding="async"
			draggable={false}
			loading="lazy"
			onError={() =>
				setFailed((state) => (state === "none" && fallback ? "src" : "all"))
			}
			src={shown}
			title={title}
		/>
	);
}

// The unusual effect --------------------------------------------------------

type UnusualMode = "live" | "hover" | "off";

/** Draws the unusual on two canvases: behind the avatar, and over the hat. */
function useUnusualCanvas(
	back: RefObject<HTMLCanvasElement | null>,
	front: RefObject<HTMLCanvasElement | null>,
	effect: UnusualEffectId | undefined,
	seed: number,
	running: boolean
): void {
	useEffect(() => {
		const backCanvas = back.current;
		const frontCanvas = front.current;
		if (!(effect && backCanvas && frontCanvas)) {
			return;
		}
		const backCtx = backCanvas.getContext("2d");
		const frontCtx = frontCanvas.getContext("2d");
		if (!(backCtx && frontCtx)) {
			return;
		}
		const fx = createUnusual(effect, seed);
		let scale = 1;
		const fit = () => {
			const ratio = Math.min(2, window.devicePixelRatio || 1);
			const px = Math.max(
				1,
				Math.round(backCanvas.getBoundingClientRect().width * ratio)
			);
			for (const canvas of [backCanvas, frontCanvas]) {
				if (canvas.width !== px) {
					canvas.width = px;
					canvas.height = px;
				}
			}
			scale = px / BOX;
		};
		const draw = () => {
			for (const [ctx, canvas] of [
				[backCtx, backCanvas],
				[frontCtx, frontCanvas],
			] as const) {
				ctx.setTransform(1, 0, 0, 1, 0, 0);
				ctx.clearRect(0, 0, canvas.width, canvas.height);
				ctx.setTransform(scale, 0, 0, scale, 0, 0);
			}
			fx.back(backCtx);
			fx.front(frontCtx);
		};
		fit();
		// Warm up, so the first frame (and the still frame) is already full.
		for (let n = 0; n < 40; n++) {
			fx.step(1 / 30);
		}
		draw();
		const resize =
			typeof ResizeObserver === "undefined"
				? null
				: new ResizeObserver(() => {
						fit();
						draw();
					});
		resize?.observe(backCanvas);
		const stop = running
			? startTicking((dt) => {
					fx.step(dt);
					draw();
				})
			: null;
		return () => {
			stop?.();
			resize?.disconnect();
		};
	}, [back, front, effect, seed, running]);
}

// The avatar ----------------------------------------------------------------

function AvatarCore({
	hovered,
	livePicture = false,
	look,
	mode,
	px,
}: {
	/** Hover state lifted to a parent (the chip); else tracked here. */
	hovered?: boolean;
	/** Stand the merc in 3D when he is the picture. */
	livePicture?: boolean;
	look: CardLook;
	mode: UnusualMode;
	/** Size in pixels; without it the size comes from CSS (--av). */
	px?: number;
}) {
	const root = useRef<HTMLSpanElement>(null);
	const back = useRef<HTMLCanvasElement>(null);
	const front = useRef<HTMLCanvasElement>(null);
	const [ownHover, setOwnHover] = useState(false);
	const [mercStands, setMercStands] = useState(false);
	const reduced = useReducedMotion();
	const frame: FrameId = look.frame ?? "casual-shell";
	const seed = hashOf(look.steamId ?? look.displayName);
	// The 512 px class picture, sized for the largest avatar (128 px, drawn at
	// 1.32 times) on a sharp screen: 46 KB as the file, a fraction so.
	const fallback = optimizedImage(
		`/assets/tf2/class-${CLASSES[seed % CLASSES.length]}.png`,
		384
	);
	const isHovered = hovered ?? ownHover;
	const showUnusual =
		!!look.unusual && (mode === "live" || (mode === "hover" && isHovered));
	const inView = useInView(root, showUnusual && mode === "live");
	const running =
		showUnusual && !reduced && (mode === "hover" ? isHovered : inView);
	useUnusualCanvas(
		back,
		front,
		showUnusual ? look.unusual : undefined,
		seed,
		running
	);
	const track = mode === "hover" && hovered === undefined;
	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: hover and focus only light the effect while the pointer is on it; nothing is activated
		// biome-ignore lint/a11y/noStaticElementInteractions: hover and focus only light the effect while the pointer is on it; nothing is activated
		<span
			className="cos-av"
			data-backdrop={look.backdrop}
			data-frame={frame}
			data-hat={look.hatImage ? "" : undefined}
			data-live={mercStands ? "" : undefined}
			onBlur={track ? () => setOwnHover(false) : undefined}
			onFocus={track ? () => setOwnHover(true) : undefined}
			onPointerEnter={track ? () => setOwnHover(true) : undefined}
			onPointerLeave={track ? () => setOwnHover(false) : undefined}
			ref={root}
			style={px ? ({ "--av": `${px}px` } as Vars) : undefined}
		>
			{look.backdrop ? (
				<span aria-hidden="true" className="cos-av__bg cos-bd" />
			) : null}
			{showUnusual ? (
				// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order
				<canvas aria-hidden="true" className="cos-av__fx" ref={back} />
			) : null}
			<FrameBack frame={frame} />
			<span className="cos-av__frame">
				<span className="cos-av__pic">
					{look.avatarUrl ? (
						<SafeImage
							className="cos-av__img"
							fallback={fallback}
							fallbackClassName="cos-av__img cos-av__img--class"
							key={look.avatarUrl}
							src={look.avatarUrl}
						/>
					) : (
						<SafeImage
							className="cos-av__img cos-av__img--class"
							key={fallback}
							src={fallback}
						/>
					)}
					{livePicture && look.merc ? (
						<MercPicture
							drawnEffect={Boolean(look.unusual)}
							look={look.merc}
							name={look.displayName}
							onStands={setMercStands}
							steamId={look.steamId}
						/>
					) : null}
				</span>
			</span>
			<FrameFront frame={frame} />
			{look.hatImage ? (
				<SafeImage
					className="cos-av__hat"
					key={look.hatImage}
					src={look.hatImage}
					title={look.hatName}
				/>
			) : null}
			{showUnusual ? (
				// biome-ignore lint/a11y/noAriaHiddenOnFocusable: a canvas is never focusable; aria-hidden keeps the drawn effect out of the reading order
				<canvas
					aria-hidden="true"
					className="cos-av__fx cos-av__fx--front"
					ref={front}
				/>
			) : null}
		</span>
	);
}

/** Just the avatar with hat, frame and unusual: for tight rows. */
export function CosmeticAvatar({
	look,
	size = 40,
}: {
	look: CardLook;
	size?: number;
}) {
	// Small avatars sit in long lists: their unusual plays on hover only.
	return (
		<AvatarCore look={look} mode={size >= 72 ? "live" : "hover"} px={size} />
	);
}

// The name ------------------------------------------------------------------

/** A name in its paint colour with its title under it. */
export function CosmeticName({ look }: { look: CardLook }) {
	const color = paintColorOf(look);
	return (
		<span className="cos-name">
			<span
				className={joinClasses(
					"cos-name__text",
					look.nameShine && "cos-name__text--shine"
				)}
				data-light={color && isLightPaint(color) ? true : undefined}
				style={color ? { color } : undefined}
			>
				<NameInPaint look={look} name={look.displayName} />
			</span>
			{look.title ? (
				<span className="cos-name__title">{look.title}</span>
			) : null}
		</span>
	);
}

// The card ------------------------------------------------------------------

function Banner({ src, hero }: { src?: string; hero: boolean }) {
	const [failed, setFailed] = useState<string | null>(null);
	if (!src || failed === src) {
		return <span className="cos-card__banner-plain" />;
	}
	const sizes = hero
		? "(max-width: 680px) 100vw, 640px"
		: "(max-width: 420px) 100vw, 380px";
	return src.startsWith("/") ? (
		<Image
			alt=""
			className="cos-card__banner-img"
			fill
			onError={() => setFailed(src)}
			sizes={sizes}
			src={src}
		/>
	) : (
		// biome-ignore lint/performance/noImgElement: a banner from another host
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: onError swaps a missing picture; it is not a user interaction
		// biome-ignore lint/correctness/useImageSize: sized by its CSS class; the picture's own size is not known ahead
		<img
			alt=""
			className="cos-card__banner-img"
			decoding="async"
			loading="lazy"
			onError={() => setFailed(src)}
			src={src}
		/>
	);
}

/** As TF2 names an item: "Genuine Santa Hat 2026", "Unusual Team Captain".
 * A Unique item has no prefix. */
function qualityPrefix(quality: CosmeticQuality): string | undefined {
	return quality === "unique" ? undefined : QUALITY_WORDS[quality];
}

function ItemLine({ look }: { look: CardLook }) {
	if (!look.hatName) {
		return null;
	}
	// An unusual effect outranks the hat's own quality, as in TF2.
	const quality: CosmeticQuality = look.unusual
		? "unusual"
		: (look.hatQuality ?? "unique");
	const prefix = qualityPrefix(quality);
	return (
		<span className="cos-card__item">
			<span
				className="cos-card__item-name"
				style={{ color: QUALITY_INK[quality] }}
			>
				{prefix ? `${prefix} ${look.hatName}` : look.hatName}
			</span>
			{look.unusual ? (
				<span className="cos-card__item-effect">
					Effect: {UNUSUAL_EFFECT_NAMES[look.unusual]}
				</span>
			) : null}
		</span>
	);
}

export function ProfileCard({
	look,
	size = "card",
	className,
	livePicture = false,
	playEffect = false,
}: {
	look: CardLook;
	size?: CardSize;
	className?: string;
	/** Card and hero: the merc in 3D when he is the picture. One card on a
	 * page at most. */
	livePicture?: boolean;
	/** Play the profile effect (public profile only). */
	playEffect?: boolean;
}) {
	const [hovered, setHovered] = useState(false);
	const plate = look.nameplate;
	// The whole name on a card: smaller type first, then two lines (sizes.css).
	const body = useRef<HTMLDivElement>(null);
	useNameFit(body, look.displayName);
	if (size === "row" || size === "chip") {
		const chip = size === "chip";
		return (
			// biome-ignore lint/a11y/noNoninteractiveElementInteractions: hover and focus only light the effect while the pointer is on it; nothing is activated
			// biome-ignore lint/a11y/noStaticElementInteractions: hover and focus only light the effect while the pointer is on it; nothing is activated
			<span
				className={joinClasses("cos-card", `cos-card--${size}`, className)}
				data-plate={plate}
				onBlur={chip ? () => setHovered(false) : undefined}
				onFocus={chip ? () => setHovered(true) : undefined}
				onPointerEnter={chip ? () => setHovered(true) : undefined}
				onPointerLeave={chip ? () => setHovered(false) : undefined}
			>
				<AvatarCore
					hovered={chip ? hovered : undefined}
					look={look}
					mode={chip ? "hover" : "off"}
				/>
				<span className="cos-card__plate" data-plate={plate}>
					<CosmeticName look={look} />
				</span>
			</span>
		);
	}
	const hero = size === "hero";
	return (
		<article
			aria-label={`${look.displayName}, profile card`}
			className={joinClasses("cos-card", `cos-card--${size}`, className)}
			data-plate={plate}
		>
			<div className="cos-card__banner">
				<Banner hero={hero} src={look.banner} />
			</div>
			<div className="cos-card__body" ref={body}>
				<div className="cos-card__avatar">
					<AvatarCore livePicture={livePicture} look={look} mode="live" />
				</div>
				<div className="cos-card__plate" data-plate={plate}>
					<CosmeticName look={look} />
				</div>
				<ItemLine look={look} />
			</div>
			{playEffect && look.profileEffect ? (
				<ProfileEffectLayer id={look.profileEffect} />
			) : null}
		</article>
	);
}
