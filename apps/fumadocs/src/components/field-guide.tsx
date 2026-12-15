// The parts that make a manual page read at a glance, in the manner of the
// Machine Attacks wiki (ma.titan.tf/wiki): a picture at the top with the page's
// numbers under it, an "In short" slip, picture cards, a row of robot faces and
// an infobox. Every picture is real TF2 art that renown.tf already serves from
// the tf-assets store (tools/tf-assets), so nothing here is drawn or generated
// and the docs image carries no copy of Valve's files.

import Link from "next/link";
import type { ReactNode } from "react";

import { linkTarget } from "@/lib/own-links";

const SITE = "https://renown.tf";

/** A renown.tf asset path ("/assets/...") as a full address; anything else as given. */
function artUrl(src: string) {
	return src.startsWith("/assets/") ? `${SITE}${src}` : src;
}

function Go({
	href,
	className,
	children,
	label,
}: {
	href: string;
	className: string;
	children: ReactNode;
	label?: string;
}) {
	if (href.startsWith("/") || href.startsWith("#")) {
		return (
			<Link aria-label={label} className={className} href={href}>
				{children}
			</Link>
		);
	}
	// renown.tf stays in this tab; only a third-party site opens a new one.
	return (
		<a
			aria-label={label}
			className={className}
			href={href}
			{...linkTarget(href)}
		>
			{children}
		</a>
	);
}

type Fact = [label: string, value: ReactNode, quality?: string];

/** TF2 item quality colours, as the site's backpack draws them on a dark panel. */
const QUALITY: Record<string, string> = {
	collectors: "#c8423f",
	genuine: "#6f9a78",
	haunted: "#38f3ab",
	normal: "#b2b2b2",
	strange: "#cf6a32",
	unique: "#ffd700",
	unusual: "#a66bd0",
	vintage: "#7493c6",
};

/** The numbers that sum a page up, as tiles. A third entry names a TF2
 * quality (unique, strange, unusual...) and paints the value in its colour. */
export function Facts({ facts }: { facts: Fact[] }) {
	return (
		<dl className="fg-facts not-prose">
			{facts.map(([k, v, q]) => (
				<div key={k}>
					<dt>{k}</dt>
					<dd style={q && QUALITY[q] ? { color: QUALITY[q] } : undefined}>
						{v}
					</dd>
				</div>
			))}
		</dl>
	);
}

/** The picture at the top of a page, a line under it and the page's numbers. */
export function PageHero({
	art,
	alt = "",
	kicker,
	line,
	facts,
	position,
}: {
	art: string;
	alt?: string;
	kicker: string;
	line?: string;
	facts?: Fact[];
	position?: string;
}) {
	return (
		<figure className="fg-hero not-prose">
			{/* biome-ignore lint/performance/noImgElement: TF2 art served by renown.tf, sized in CSS */}
			<img
				alt={alt}
				className="fg-hero-art"
				decoding="async"
				fetchPriority="high"
				height={360}
				src={artUrl(art)}
				style={position ? { objectPosition: position } : undefined}
				width={720}
			/>
			<figcaption className="fg-hero-cap">
				<span className="fg-hero-kicker">{kicker}</span>
				{line ? <span className="fg-hero-line">{line}</span> : null}
			</figcaption>
			{facts?.length ? <Facts facts={facts} /> : null}
		</figure>
	);
}

/** The page in a few lines, for anyone who reads nothing else. */
export function InShort({
	children,
	title = "In short",
}: {
	children: ReactNode;
	title?: string;
}) {
	return (
		<aside aria-label={title} className="fg-short">
			<p className="fg-short-title">{title}</p>
			{children}
		</aside>
	);
}

/** A grid of picture cards. */
export function PicCards({
	children,
	small,
}: {
	children: ReactNode;
	small?: boolean;
}) {
	return (
		<div className="fg-cards not-prose" data-small={small ? "" : undefined}>
			{children}
		</div>
	);
}

/** One picture card: art, a title, a few tags and a line. Links when it has an href. */
export function PicCard({
	art,
	title,
	href,
	tags,
	fit,
	children,
}: {
	art: string;
	title: string;
	href?: string;
	tags?: string[];
	fit?: "contain";
	children?: ReactNode;
}) {
	const body = (
		<>
			<span className="fg-card-art" data-fit={fit}>
				{/* biome-ignore lint/performance/noImgElement: TF2 art served by renown.tf, sized in CSS */}
				<img
					alt=""
					decoding="async"
					height={180}
					loading="lazy"
					src={artUrl(art)}
					width={320}
				/>
			</span>
			<span className="fg-card-body">
				<b className="fg-card-title">{title}</b>
				{tags?.length ? (
					<span className="fg-card-tags">
						{tags.map((t) => (
							<span key={t}>{t}</span>
						))}
					</span>
				) : null}
				{children ? <span className="fg-card-text">{children}</span> : null}
			</span>
		</>
	);
	return href ? (
		<Go className="fg-card" href={href}>
			{body}
		</Go>
	) : (
		<div className="fg-card">{body}</div>
	);
}

/** A row of robot, boss or item pictures with their names. */
export function Faces({
	items,
}: {
	items: [src: string, label: string, note?: string][];
}) {
	return (
		<ul className="fg-faces not-prose">
			{items.map(([src, label, note]) => (
				<li key={label}>
					{/* biome-ignore lint/performance/noImgElement: TF2 art served by renown.tf, sized in CSS */}
					<img
						alt=""
						decoding="async"
						height={120}
						loading="lazy"
						src={artUrl(src)}
						width={120}
					/>
					<b>{label}</b>
					{note ? <span>{note}</span> : null}
				</li>
			))}
		</ul>
	);
}

/** The box at the top right of a page: a picture, its facts and a line. */
export function Infobox({
	name,
	art,
	facts,
	quote,
}: {
	name: string;
	art: string;
	facts: Fact[];
	quote?: string;
}) {
	return (
		<aside aria-label={`${name} at a glance`} className="fg-ibox not-prose">
			<p className="fg-ibox-name">{name}</p>
			{/* biome-ignore lint/performance/noImgElement: TF2 art served by renown.tf, sized in CSS */}
			<img
				alt=""
				className="fg-ibox-art"
				decoding="async"
				height={200}
				src={artUrl(art)}
				width={240}
			/>
			<dl>
				{facts.map(([k, v]) => (
					<div key={k}>
						<dt>{k}</dt>
						<dd>{v}</dd>
					</div>
				))}
			</dl>
			{quote ? <p className="fg-ibox-quote">{quote}</p> : null}
		</aside>
	);
}

/** Steps as numbered tiles in a row: how a thing goes, start to finish. */
export function Flow({ steps }: { steps: [title: string, text: string][] }) {
	return (
		<ol className="fg-flow not-prose">
			{steps.map(([title, text], i) => (
				<li key={title}>
					<span className="fg-flow-n">{i + 1}</span>
					<b>{title}</b>
					<span>{text}</span>
				</li>
			))}
		</ol>
	);
}
