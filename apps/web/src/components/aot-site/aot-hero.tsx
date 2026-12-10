import Image from "next/image";
import Link from "next/link";
import type { CSSProperties } from "react";

import { optimized, STOPS, TITLE_LETTERS } from "./aot-facts";

// The header of the Attack on Teufort page: a postcard title whose letters
// each hold a scene from one of the tour's maps, a "major update" sticker,
// and a fan of postcards, one per stop, that jump down to that stop.

export function AotTopBar() {
	return (
		<div className="aot-top">
			<Image
				alt="Attack on Teufort"
				className="aot-top__logo"
				height={645}
				loading="eager"
				src="/assets/aot/logo/aot-logo.svg"
				unoptimized
				width={1600}
			/>
			<p>
				Co-op Mann vs. Machine on normal TF2 maps. Any server can run it, and
				Renown does.
			</p>
			<Link aria-label="Renown home" className="aot-top__home" href="/">
				<Image
					alt=""
					height={28}
					src="/assets/renown/logo/rosette-round-128.png"
					width={28}
				/>
				<span>Renown</span>
			</Link>
		</div>
	);
}

export function AotHero() {
	return (
		<div className="aot-hero">
			<div aria-hidden className="aot-hero__sky">
				<Image
					alt=""
					className="aot-hero__photo"
					fetchPriority="high"
					fill
					loading="eager"
					preload
					sizes="100vw"
					src="/assets/maps/ctf_2fort.png"
				/>
			</div>

			<div className="aot-hero__inner">
				<p className="aot-hero__pre">Mann Co. Tourism Board presents</p>
				<h1 className="aot-title">
					<span className="aot-title__small">Attack on </span>
					{/* Each letter is two layers: a cream outline with a hard
					    shadow behind, and the scene clipped to the glyph in front.
					    The outline draws its letter from data-letter in CSS, so
					    the heading's text holds each letter once. */}
					<span className="aot-title__big">
						{TITLE_LETTERS.map((item, index) => (
							<span
								className="aot-title__letter"
								// biome-ignore lint/suspicious/noArrayIndexKey: fixed letters
								key={index}
								style={
									{
										"--at": item.at,
										"--i": index,
										"--img": `url("${optimized(item.photo)}")`,
									} as CSSProperties
								}
							>
								<span
									aria-hidden
									className="aot-title__shade"
									data-letter={item.letter}
								/>
								<span className="aot-title__fill">{item.letter}</span>
							</span>
						))}
					</span>
				</h1>
				<p className="aot-sticker">Major update</p>
				<p className="aot-hero__dek">
					Mann vs. Machine comes to the maps you know. Five stops, one bomb and
					a whole lot of robots.
				</p>

				<nav aria-label="Tour stops" className="aot-cards">
					<ol>
						{STOPS.map((stop, index) => (
							<li key={stop.id} style={{ "--i": index - 2 } as CSSProperties}>
								<a className="aot-card" href={`#stop-${stop.id}`}>
									<Image
										alt=""
										className="aot-card__photo"
										height={360}
										loading="eager"
										sizes="(max-width: 700px) 20vw, 200px"
										src={stop.photo}
										style={{ "--focus": stop.focus } as CSSProperties}
										width={220}
									/>
									<span className="aot-card__num">{index + 1}</span>
									<span className="aot-card__name">{stop.name}</span>
									<span className="aot-card__mode">{stop.modeShort}</span>
								</a>
							</li>
						))}
					</ol>
				</nav>
			</div>
		</div>
	);
}
