// The crate of the full unbox, drawn: boards, frame, corners and padlock (or
// a ribbon and bow on a gift), with the flash, ring and splinters it bursts
// into. A crate with a picture shows the picture in place of the boards.

import Image from "next/image";
import type { CSSProperties } from "react";

import type { UnboxCrate } from "./unbox-items";

const SPLINTERS = Array.from({ length: 16 }, (_, index) => {
	const angle = (index * 360) / 16 + ((index * 47) % 23) - 11;
	return {
		angle,
		distance: 110 + ((index * 53) % 90),
		length: 10 + ((index * 29) % 16),
		spin: ((index * 137) % 540) - 270,
	};
});
export function CrateArt({ crate }: { crate: UnboxCrate }) {
	const look = crate.look ?? "supply";
	return (
		<div aria-hidden="true" className="ub-crate" data-look={look}>
			<div className="ub-crate__box">
				{crate.image ? (
					<Image
						alt=""
						className="ub-crate__photo"
						height={240}
						src={crate.image}
						unoptimized
						width={240}
					/>
				) : (
					<>
						<span className="ub-crate__lid" />
						{[0, 1, 2].map((board) => (
							<span className="ub-crate__board" data-board={board} key={board}>
								{board === 1 ? (
									<b className="ub-crate__stencil">
										{crate.stencil ?? "Mann Co."}
										{crate.series ? <small>{crate.series}</small> : null}
									</b>
								) : null}
							</span>
						))}
						<span className="ub-crate__frame" />
						{["tl", "tr", "bl", "br"].map((corner) => (
							<span
								className="ub-crate__corner"
								data-corner={corner}
								key={corner}
							/>
						))}
					</>
				)}
				{look === "gift" ? (
					<>
						<span className="ub-crate__ribbon" data-dir="down" />
						<span className="ub-crate__ribbon" data-dir="across" />
						<svg
							aria-hidden="true"
							className="ub-crate__bow"
							viewBox="0 0 120 70"
						>
							<path d="M60 38C40 6 6 4 8 30s38 16 52 8Z" fill="#b8383b" />
							<path d="M60 38c20-32 54-34 52-8s-38 16-52 8Z" fill="#b8383b" />
							<path
								d="M60 38C44 18 22 14 18 28c10 6 28 10 42 10Z"
								fill="#7a2427"
							/>
							<path
								d="M60 38c16-20 38-24 42-10-10 6-28 10-42 10Z"
								fill="#7a2427"
							/>
							<rect
								fill="#d24b4e"
								height="16"
								rx="5"
								width="18"
								x="51"
								y="30"
							/>
						</svg>
					</>
				) : (
					<span className="ub-crate__lock">
						<i />
					</span>
				)}
			</div>
			<span className="ub-crate__flash" />
			<span className="ub-crate__ring" />
			<span className="ub-crate__splinters">
				{SPLINTERS.map((bit) => (
					<i
						key={bit.angle}
						style={
							{
								"--a": `${bit.angle}deg`,
								"--d": `${bit.distance}px`,
								"--l": `${bit.length}px`,
								"--s": `${bit.spin}deg`,
							} as CSSProperties
						}
					/>
				))}
			</span>
		</div>
	);
}
