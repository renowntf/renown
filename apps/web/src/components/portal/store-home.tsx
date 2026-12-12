"use client";

// The Mann Co. Store's front page, after TF2's own: the Mann Co. stamp,
// Saxton Hale with this week's featured item and its starburst price, his
// letter on paper, and his picks of the week on the grey band below it.
// Everything shown is a real good of the Catalog: the featured item and the
// picks change every Monday (featuredGoods, store-goods.ts).

import Image from "next/image";
import type { CSSProperties } from "react";

import type { StoreGood } from "./store-goods";
import { priceWords, StorePrice } from "./store-price";
import { GoodArt, goodInk } from "./store-tile";

const ART = "/assets/tf2/store";

export function StoreHome({
	featured,
	onOpen,
	onShop,
	stocked,
}: {
	/** This week's goods: the first is the featured item, the rest picks. */
	featured: readonly StoreGood[];
	onOpen: (good: StoreGood) => void;
	/** Opens the item shelves; none while no shelf is stocked. */
	onShop: (() => void) | null;
	/** How many goods stand on the shelves. */
	stocked: number;
}) {
	const [hero, ...picks] = featured;
	return (
		<div className="mc-home">
			<div className="mc-home__front">
				<Image
					alt="Mann Co. We sell products and get in fights."
					className="mc-home__logo"
					height={503}
					priority
					src={`${ART}/mann-co-logo.webp`}
					unoptimized
					width={504}
				/>
				<div className="mc-home__saxton">
					<Image
						alt="Saxton Hale gives the shelves a thumbs up"
						fetchPriority="high"
						height={509}
						loading="eager"
						// On a phone Saxton is the largest thing on the first screen, so
						// he loads with the page instead of waiting to be scrolled to.
						priority
						src={`${ART}/saxton.webp`}
						unoptimized
						width={508}
					/>
					{hero ? (
						<button
							aria-label={`Featured item: ${hero.name}, ${priceWords(hero.bars)}`}
							className="mc-feature"
							data-sound="item-pick"
							data-testid="store-featured"
							data-type={hero.type}
							onClick={() => onOpen(hero)}
							style={{ "--quality": goodInk(hero) } as CSSProperties}
							type="button"
						>
							<span className="mc-feature__flag">Featured item!</span>
							<span className="mc-feature__name">{hero.name}</span>
							<GoodArt good={hero} />
							<span className="mc-feature__burst">
								<StorePrice bars={hero.bars} />
							</span>
						</button>
					) : null}
				</div>
			</div>

			<article className="mc-letter">
				<div className="mc-letter__page">
					<h2>The store is open!</h2>
					<p>
						Welcome to Mann Co., mercenary. Every hat, paint can and taunt on
						these shelves is paid for in Australium bars, and bars are what you
						are paid for doing your job: contracts, daily duty and levelling up.
					</p>
					<p>
						Money buys none of it. Have a good look at anything before it goes
						in your cart.
					</p>
					<p className="mc-letter__sign">
						<Image
							alt="Saxton Hale"
							height={252}
							src={`${ART}/saxton-signature.webp`}
							unoptimized
							width={243}
						/>
						<small>CEO, Mann Co.</small>
					</p>
				</div>
				{picks.length > 0 ? (
					<section aria-label="Saxton's picks" className="mc-letter__band">
						<h3>Saxton's picks this week</h3>
						<ul className="mc-picks">
							{picks.map((good) => (
								<li key={good.id}>
									<button
										aria-label={`${good.name}, ${priceWords(good.bars)}`}
										className="mc-pick"
										data-sound="item-pick"
										data-sound-hover="item-hover"
										data-type={good.type}
										onClick={() => onOpen(good)}
										type="button"
									>
										<GoodArt good={good} />
										<span className="mc-pick__name">{good.name}</span>
										<StorePrice bars={good.bars} />
									</button>
								</li>
							))}
						</ul>
					</section>
				) : null}
				{onShop ? (
					<div className="mc-letter__go">
						<p>
							{stocked === 1
								? "1 item on the shelves"
								: `${stocked} items on the shelves`}
						</p>
						<button
							className="mc-btn mc-btn--go mc-btn--lg"
							data-testid="store-start"
							onClick={onShop}
							type="button"
						>
							Start shopping
						</button>
					</div>
				) : null}
			</article>
		</div>
	);
}
