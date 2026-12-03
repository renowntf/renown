// The pieces of the brand kit page: a chapter heading, a logo on its
// backdrop with its downloads, and the "don't" marks with their stamps.

import Image from "next/image";
import type { ReactNode } from "react";

import type { BrandLogo } from "./brand-facts";

/** A numbered chapter, like the parts of the Season 0 page. */
export function BrandChapter({
	children,
	id,
	kicker,
	lead,
	title,
}: {
	children: ReactNode;
	id: string;
	kicker: string;
	lead?: string;
	title: string;
}) {
	return (
		<section aria-labelledby={`${id}-title`} className="bk-chapter" id={id}>
			<header className="bk-chapter__head">
				<p className="bk-chapter__kicker">{kicker}</p>
				<h2 id={`${id}-title`}>{title}</h2>
				{lead ? <p className="bk-chapter__lead">{lead}</p> : null}
			</header>
			{children}
		</section>
	);
}

const pngLabel = (png: string) =>
	png.endsWith("w") ? `PNG ${png.slice(0, -1)} wide` : `PNG ${png} px`;

/** One logo, shown on the backdrop it is made for, with its two downloads. */
export function LogoCard({
	logo,
	wide = false,
}: {
	logo: BrandLogo;
	wide?: boolean;
}) {
	const [width, height] = logo.size;
	return (
		<li className="bk-logo" data-wide={wide}>
			<div className="bk-logo__stage" data-backdrop={logo.backdrop}>
				<Image
					alt={`Renown ${logo.name} logo`}
					className="bk-logo__art"
					height={height}
					src={`/brand/${logo.file}.svg`}
					unoptimized
					width={width}
				/>
			</div>
			<div className="bk-logo__info">
				<h3>{logo.name}</h3>
				<p>{logo.note}</p>
				<div className="bk-logo__get">
					<a
						className="rn-btn rn-btn--sm"
						download
						href={`/brand/${logo.file}.svg`}
					>
						SVG
					</a>
					<a
						className="rn-btn rn-btn--sm"
						download
						href={`/brand/${logo.file}-${logo.png}.png`}
					>
						{pngLabel(logo.png)}
					</a>
				</div>
			</div>
		</li>
	);
}

/** A mark that breaks a rule, with a rubber "NO" stamp across it. */
export function DontCard({ id, label }: { id: string; label: string }) {
	return (
		<li className="bk-dont">
			<div className="bk-dont__stage">
				<Image
					alt=""
					className="bk-dont__art"
					data-dont={id}
					height={508}
					src="/brand/renown-rosette-red.svg"
					unoptimized
					width={406}
				/>
				<span aria-hidden className="bk-dont__stamp">
					No
				</span>
			</div>
			<p>{label}</p>
		</li>
	);
}
