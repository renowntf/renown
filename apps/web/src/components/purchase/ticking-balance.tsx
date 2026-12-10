"use client";

// Balances that count down in step with the purchase animation.

import { useEffect, useRef, useState } from "react";

import { prefersReducedMotion } from "@/lib/reduced-motion";

import { BarAmount } from "../tf-backpack-art";
import { formatAmount, type PurchaseCurrency } from "./purchase-fx-options";

/** When the icon of the buy in progress lands. Balances shown elsewhere wait
 * for it before they count down. */
let landingAt = 0;

/** Sets when the icon of the buy in progress lands (playPurchaseFx). */
export function setLandingAt(at: number): void {
	landingAt = at;
}

/**
 * Eases from `from` to `to` over `duration` ms (fast, then slow), calling
 * `onValue` every frame. Returns the cancel.
 */
function tween(
	from: number,
	to: number,
	duration: number,
	onValue: (value: number) => void
): () => void {
	let frame = 0;
	const began = performance.now();
	const step = (now: number) => {
		const t = duration > 0 ? Math.min(1, (now - began) / duration) : 1;
		onValue(from + (to - from) * (1 - (1 - t) ** 3));
		if (t < 1) {
			frame = requestAnimationFrame(step);
		}
	};
	frame = requestAnimationFrame(step);
	return () => cancelAnimationFrame(frame);
}

/** A number counting from `from` to `to` once `start` turns true. */
export function useCountDown(
	from: number,
	to: number,
	start: boolean,
	duration: number
): number {
	const [value, setValue] = useState(from);
	useEffect(() => {
		if (!start) {
			return;
		}
		return tween(from, to, duration, setValue);
	}, [start, from, to, duration]);
	return value;
}

/**
 * An amount in its currency: bars as the bar and the whole number, shards
 * and credits in words (`unit` in place of the usual word).
 */
export function Amount({
	amount,
	currency,
	unit,
}: {
	amount: number;
	currency: PurchaseCurrency;
	unit?: string;
}) {
	return currency === "bars" ? (
		<BarAmount amount={amount} />
	) : (
		<>{formatAmount(amount, currency, unit)}</>
	);
}

/**
 * A balance that counts down when it drops, in step with the purchase
 * animation: it waits for the bought icon to land, then ticks. Rises (and
 * everything, with less motion) show at once.
 */
export function TickingBalance({
	currency,
	unit,
	value,
}: {
	currency: PurchaseCurrency;
	/** The word after the number, in place of the usual one ("Spell Shards"). */
	unit?: string;
	value: number;
}) {
	const [shown, setShown] = useState(value);
	const current = useRef(value);
	useEffect(() => {
		const before = current.current;
		if (value >= before || prefersReducedMotion()) {
			current.current = value;
			setShown(value);
			return;
		}
		let cancel: () => void = () => undefined;
		const timer = window.setTimeout(
			() => {
				cancel = tween(before, value, 650, (next) => {
					current.current = next;
					setShown(next);
				});
			},
			Math.max(0, landingAt - performance.now())
		);
		return () => {
			window.clearTimeout(timer);
			cancel();
		};
	}, [value]);
	return (
		<span className="pfx-left">
			<Amount amount={shown} currency={currency} unit={unit} />
		</span>
	);
}
