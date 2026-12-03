// One item card of the full unbox: it rises when dealt, with the quality
// stamped on, the name typed in place and the Unusual swirl.

import Image from "next/image";
import type { CSSProperties } from "react";

import { isRare, qualityWordOf, toneOf, type UnboxItem } from "./unbox-items";
import { UnusualSwirl } from "./unusual-swirl";

export function ItemCard({
	dealt,
	index,
	item,
}: {
	dealt: boolean;
	index: number;
	item: UnboxItem;
}) {
	const rare = isRare(item);
	const unusual = item.quality === "unusual";
	const letters = Array.from(item.name);
	// The name types out in at most about 0.7 s, however long it is.
	const step = Math.min(34, 700 / Math.max(1, letters.length));
	const qualityWord = qualityWordOf(item);
	return (
		<li
			className="ub-card"
			data-dealt={dealt}
			data-quality={item.quality}
			data-rare={rare}
			style={
				{
					"--quality": toneOf(item),
					"--tilt": `${index % 2 === 0 ? -5 : 4}deg`,
				} as CSSProperties
			}
		>
			<div className="ub-card__art">
				{rare ? <span aria-hidden="true" className="ub-card__rays" /> : null}
				{dealt && unusual ? <UnusualSwirl /> : null}
				<span className="ub-card__pic">
					{item.image ? (
						<Image
							alt=""
							height={160}
							src={item.image}
							unoptimized
							width={160}
						/>
					) : (
						item.art
					)}
				</span>
				{item.count && item.count > 1 ? (
					<b className="ub-card__count">x{item.count}</b>
				) : null}
			</div>
			<p className="ub-card__quality">{qualityWord}</p>
			<p className="ub-card__name">
				<span className="ub-sr">{item.name}</span>
				<span aria-hidden="true">
					{letters.map((letter, at) => (
						<span
							// biome-ignore lint/suspicious/noArrayIndexKey: letters in order
							key={at}
							style={{ "--t": `${Math.round(at * step)}ms` } as CSSProperties}
						>
							{letter}
						</span>
					))}
				</span>
			</p>
			{item.note ? <p className="ub-card__note">{item.note}</p> : null}
		</li>
	);
}
