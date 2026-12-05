"use client";

// The Mann Co. till slip of one buy: it feeds out of the pressed button,
// tears off, gets the PAID stamp, sends the icon flying and falls away.
// The look and the motion are styles/purchase.css; the timeline matches it.

import {
	type CSSProperties,
	useCallback,
	useEffect,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import { metalParts } from "../cosmetics/types";
import {
	formatNumber,
	Glyph,
	MVM_CASH_IMAGE_URL,
	SPELL_SHARD_IMAGE_URL,
} from "../portal/shared";
import { TfMetal } from "../tf-backpack-art";
import {
	CALM_TIMES,
	formatAmount,
	type Phase,
	type PurchaseCurrency,
	type PurchaseFxOptions,
	sfx,
	TIMES,
} from "./purchase-fx-options";
import { jolt } from "./purchase-page";
import { useCountDown } from "./ticking-balance";
import { useIconFlight } from "./use-icon-flight";

function Price({
	amount,
	currency,
}: {
	amount: number;
	currency: PurchaseCurrency;
}) {
	if (amount <= 0) {
		return <>Free</>;
	}
	if (currency === "metal") {
		return (
			<>
				{metalParts(amount).map((part) => (
					<span className="pfx-metal" key={part.kind}>
						<TfMetal className="pfx-ingot" kind={part.kind} />
						{part.count}
						<small>{part.name}</small>
					</span>
				))}
			</>
		);
	}
	return (
		<>
			{/* biome-ignore lint/performance/noImgElement: a 22px icon in a portal layer */}
			<img
				alt=""
				className="pfx-coin"
				height={22}
				src={currency === "shards" ? SPELL_SHARD_IMAGE_URL : MVM_CASH_IMAGE_URL}
				width={22}
			/>
			{formatNumber(amount)}
			<small>{currency === "shards" ? "shards" : "credits"}</small>
		</>
	);
}

interface Placement {
	dir: "center" | "down" | "up";
	feed: CSSProperties;
	mouth: CSSProperties;
}

function place(
	anchor: DOMRect | null,
	width: number,
	height: number
): Placement {
	const vw = document.documentElement.clientWidth;
	const vh = window.innerHeight;
	const room = height + 18;
	if (anchor) {
		const center = anchor.left + anchor.width / 2;
		const left = Math.min(Math.max(12, center - width / 2), vw - width - 12);
		const mouth = { left: left - 6, width: width + 12 };
		if (anchor.top >= room) {
			return {
				dir: "up",
				feed: { bottom: vh - anchor.top - 3, left, width },
				mouth: { ...mouth, top: anchor.top - 6 },
			};
		}
		if (vh - anchor.bottom >= room) {
			return {
				dir: "down",
				feed: { left, top: anchor.bottom - 3, width },
				mouth: { ...mouth, top: anchor.bottom - 2 },
			};
		}
	}
	return {
		dir: "center",
		feed: {
			left: (vw - width) / 2,
			top: Math.max(12, (vh - height) / 2),
			width,
		},
		mouth: {},
	};
}

export function PurchaseReceipt({
	anchor,
	calm,
	fx,
	onDone,
	order,
	pressed,
	width,
}: {
	anchor: DOMRect | null;
	calm: boolean;
	fx: PurchaseFxOptions;
	onDone: () => void;
	order: { date: string; number: string };
	pressed: Element | null;
	width: number;
}) {
	const times = calm ? CALM_TIMES : TIMES;
	const [placement, setPlacement] = useState<Placement | null>(null);
	const [phase, setPhase] = useState<Phase>("feed");
	const [bag, setBag] = useState(false);
	const slip = useRef<HTMLDivElement | null>(null);
	const feed = useRef<HTMLDivElement | null>(null);
	const art = useRef<HTMLImageElement | null>(null);
	const flyer = useRef<HTMLImageElement | null>(null);
	const bagRef = useRef<HTMLSpanElement | null>(null);
	const timers = useRef<number[]>([]);
	const done = useRef(onDone);
	done.current = onDone;

	const hasBalance = typeof fx.balance === "number";
	const after = fx.balance ?? 0;
	const left = useCountDown(
		after + fx.price,
		after,
		phase === "fly" || phase === "out",
		calm ? 0 : 600
	);

	// Placed before the first paint, once the slip's height is known.
	useLayoutEffect(() => {
		if (slip.current) {
			setPlacement(place(anchor, width, slip.current.offsetHeight + 10));
		}
	}, [anchor, width]);
	const showBag = useCallback(() => setBag(true), []);
	useIconFlight({
		art,
		bag: bagRef,
		flight: times.flight,
		flyer,
		flying: phase === "fly" && !calm,
		onNoTarget: showBag,
		target: fx.target ?? "backpack",
	});

	const placed = placement !== null;
	useEffect(() => {
		if (!placed) {
			return;
		}
		const at = (ms: number, run: () => void) => {
			timers.current.push(window.setTimeout(run, ms));
		};
		if (!calm) {
			at(times.tear, () => {
				setPhase("torn");
				sfx("item-paper", "item-paper", 0.7);
			});
		}
		at(times.stamp, () => setPhase("stamp"));
		at(times.stamp + times.impact, () => {
			sfx("purchase-stamp", "item-drop");
			if (!calm) {
				jolt(feed.current);
				jolt(pressed?.closest(".rn-offer, .rn-paper, .rn-panel") ?? null);
			}
		});
		at(times.fly, () => setPhase("fly"));
		at(times.fly + times.flight, () => sfx("bought", "bought", 0.8));
		at(times.out, () => setPhase("out"));
		at(times.gone, () => done.current());
		const pending = timers.current;
		return () => {
			for (const timer of pending) {
				window.clearTimeout(timer);
			}
			pending.length = 0;
		};
	}, [placed, calm, times, pressed]);

	// The slip never blocks the page: clicks go through it. A click anywhere,
	// or Escape, sends it away early.
	useEffect(() => {
		let gone = false;
		function dismiss() {
			if (gone) {
				return;
			}
			gone = true;
			for (const timer of timers.current) {
				window.clearTimeout(timer);
			}
			timers.current.length = 0;
			setPhase("out");
			timers.current.push(window.setTimeout(() => done.current(), 380));
		}
		function onKey(event: KeyboardEvent) {
			if (event.key === "Escape") {
				dismiss();
			}
		}
		window.addEventListener("keydown", onKey);
		window.addEventListener("pointerdown", dismiss, { passive: true });
		return () => {
			window.removeEventListener("keydown", onKey);
			window.removeEventListener("pointerdown", dismiss);
		};
	}, []);

	const quantity = fx.quantity ?? 1;

	return (
		<div
			aria-hidden="true"
			className="pfx"
			data-dir={placement?.dir}
			data-phase={phase}
			style={placement ? undefined : { visibility: "hidden" }}
		>
			<div className="pfx-feed" ref={feed} style={placement?.feed ?? { width }}>
				<div className="pfx-slip" ref={slip}>
					<header className="pfx-head">
						<span className="pfx-brand">Mann Co.</span>
						<span className="pfx-sub">Store receipt</span>
						<span className="pfx-order">
							<span>Order {order.number}</span>
							<span>{order.date}</span>
						</span>
					</header>
					<div className="pfx-cut" />
					<div className="pfx-line">
						<span className="pfx-art">
							{fx.image ? (
								// biome-ignore lint/performance/noImgElement: measured and cloned for the flight
								<img alt="" height={44} ref={art} src={fx.image} width={44} />
							) : (
								<Glyph name="tab-store" />
							)}
						</span>
						<span className="pfx-name">
							{fx.item}
							{fx.detail ? <small>{fx.detail}</small> : null}
						</span>
						<span className="pfx-qty">x{quantity}</span>
					</div>
					<div className="pfx-cut" />
					<dl className="pfx-sums">
						<dt>Paid</dt>
						<dd>
							<Price amount={fx.price} currency={fx.currency} />
						</dd>
						{hasBalance ? (
							<>
								<dt>Left</dt>
								<dd>
									<span className="pfx-left">
										{formatAmount(left, fx.currency)}
									</span>
								</dd>
							</>
						) : null}
					</dl>
					<p className="pfx-foot">
						All sales final. Mann Co. accepts no liability whatsoever.
					</p>
					<span className="rn-stamp pfx-stamp">Paid</span>
				</div>
			</div>
			<span className="pfx-mouth" style={placement?.mouth} />
			{fx.image ? (
				// biome-ignore lint/performance/noImgElement: the flying copy of the icon
				// biome-ignore lint/correctness/useImageSize: the flying copy of an icon, sized by its CSS class
				<img alt="" className="pfx-flyer" ref={flyer} src={fx.image} />
			) : null}
			{bag ? (
				<span className="pfx-bag" ref={bagRef}>
					<Glyph
						name={
							(fx.target ?? "backpack") === "loadout"
								? "tab-loadout"
								: "tab-items"
						}
					/>
				</span>
			) : null}
		</div>
	);
}
