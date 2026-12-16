"use client";

// The Renown x Alchemy cross-promo on the site: what each surface shows, the
// click report and the three looks the four surfaces use.
//   GET  /api/renown/tentpoles?surface=  what one surface shows now
//   POST /api/renown/xpromo/click        one click, as {surface, campaign}
// Each surface asks the API once per visit. Until it answers, or when it
// fails, `promoFor` over the calendar bundled in @renown/game-data stands in,
// so the quiet cards show before the API does.

import { env } from "@renown/env/web";
import type { ResolvedPromo, XpromoSurface } from "@renown/game-data";
import { xpromoUrl } from "@renown/game-data";
import {
	type ReactNode,
	useEffect,
	useId,
	useState,
	useSyncExternalStore,
} from "react";

import { linkTarget } from "../lib/site";
import {
	localPromo,
	parsePromo,
	surfacePromoPath,
	XPROMO_CLICK_PATH,
	xpromoClickBody,
	xpromoDismissKey,
} from "./xpromo-data";

import "../styles/xpromo.css";

const answers = new Map<XpromoSurface, ResolvedPromo | null>();
const asked = new Set<XpromoSurface>();
const listeners = new Set<() => void>();
let version = 0;

function ask(surface: XpromoSurface) {
	if (asked.has(surface)) {
		return;
	}
	asked.add(surface);
	Promise.resolve()
		.then(() =>
			fetch(new URL(surfacePromoPath(surface), env.NEXT_PUBLIC_SERVER_URL))
		)
		.then(async (response) => {
			const answer = response.ok
				? parsePromo(await response.json().catch(() => null), surface)
				: undefined;
			if (answer === undefined) {
				return;
			}
			answers.set(surface, answer);
			version += 1;
			for (const listener of listeners) {
				listener();
			}
		})
		.catch(() => {
			// No API: the bundled calendar stays.
		});
}

function subscribe(listener: () => void): () => void {
	listeners.add(listener);
	return () => listeners.delete(listener);
}

const readVersion = () => version;
/** Nothing on the server: the promo depends on today and on the API. */
const readServer = () => -1;

/** What one surface shows now, or null when it shows nothing. */
export function usePromo(surface: XpromoSurface): ResolvedPromo | null {
	const seen = useSyncExternalStore(subscribe, readVersion, readServer);
	useEffect(() => ask(surface), [surface]);
	if (seen < 0) {
		return null;
	}
	const answer = answers.get(surface);
	return answer === undefined ? localPromo(surface) : answer;
}

/** Counts a click without holding up the link. */
export function reportXpromoClick(surface: XpromoSurface, campaign: string) {
	const body = xpromoClickBody(surface, campaign);
	try {
		const url = new URL(
			XPROMO_CLICK_PATH,
			env.NEXT_PUBLIC_SERVER_URL
		).toString();
		if (navigator.sendBeacon?.(url, body)) {
			return;
		}
		fetch(url, { body, keepalive: true, method: "POST" }).catch(() => {
			// A lost count never bothers the merc.
		});
	} catch {
		// Same: the link still opens.
	}
}

/** A real link to the promo's target that reports the click. Alchemy is ours,
 * so it stays in the tab (lib/site linkTarget). */
export function XpromoLink({
	children,
	className,
	promo,
	surface,
}: {
	children: ReactNode;
	className?: string;
	promo: ResolvedPromo;
	surface: XpromoSurface;
}) {
	const report = () => reportXpromoClick(surface, promo.campaign);
	const href = xpromoUrl(promo, surface);
	return (
		<a
			className={className}
			data-campaign={promo.campaign}
			data-surface={surface}
			href={href}
			onAuxClick={(event) => {
				if (event.button === 1) {
					report();
				}
			}}
			onClick={report}
			{...linkTarget(href)}
		>
			{children}
		</a>
	);
}

/** The card on Play and under the run report: quiet, louder in a tentpole. */
export function XpromoCard({
	surface,
}: {
	surface: "renown-play-card" | "renown-run-report";
}) {
	const promo = usePromo(surface);
	const headingId = useId();
	if (!promo) {
		return null;
	}
	const { copy, loud } = promo;
	return (
		<aside
			aria-labelledby={headingId}
			className={`rn-panel xp-card${loud ? " is-loud" : ""}`}
			data-testid={`xpromo-${surface}`}
		>
			<div className="xp-card__text">
				<p className="xp-card__head" id={headingId}>
					{copy.headline}
				</p>
				<p className="xp-card__body">{copy.body}</p>
			</div>
			<XpromoLink
				className={`rn-btn rn-btn--sm${loud ? " rn-btn--gold" : ""} xp-card__go`}
				promo={promo}
				surface={surface}
			>
				{copy.cta}
			</XpromoLink>
		</aside>
	);
}

/** The small-print footer link. */
export function XpromoFooterLink() {
	const promo = usePromo("renown-footer");
	if (!promo) {
		return null;
	}
	return (
		<XpromoLink className="xp-foot" promo={promo} surface="renown-footer">
			{promo.copy.headline}
		</XpromoLink>
	);
}

function isDismissed(campaign: string): boolean {
	try {
		return window.localStorage.getItem(xpromoDismissKey(campaign)) === "1";
	} catch {
		return false;
	}
}

/** The loud banner: only while a tentpole runs, closed per campaign. */
export function XpromoBanner() {
	const promo = usePromo("renown-banner");
	const [closed, setClosed] = useState<readonly string[]>([]);
	const headingId = useId();
	if (
		!promo ||
		closed.includes(promo.campaign) ||
		isDismissed(promo.campaign)
	) {
		return null;
	}
	const { campaign, copy } = promo;
	return (
		<aside
			aria-labelledby={headingId}
			className="rn-panel xp-banner"
			data-testid="xpromo-renown-banner"
		>
			<p className="xp-banner__text">
				<b id={headingId}>{copy.headline}</b>
				<span>{copy.body}</span>
			</p>
			<XpromoLink
				className="rn-btn rn-btn--sm rn-btn--gold xp-banner__go"
				promo={promo}
				surface="renown-banner"
			>
				{copy.cta}
			</XpromoLink>
			<button
				aria-label={`Hide: ${copy.headline}`}
				className="xp-banner__close"
				data-sound="panel-close"
				onClick={() => {
					try {
						window.localStorage.setItem(xpromoDismissKey(campaign), "1");
					} catch {
						// Private mode: it stays closed for this visit only.
					}
					setClosed((current) => [...current, campaign]);
				}}
				title="Hide"
				type="button"
			>
				<svg aria-hidden="true" viewBox="0 0 16 16">
					<path d="M4 4l8 8M12 4l-8 8" />
				</svg>
			</button>
		</aside>
	);
}
