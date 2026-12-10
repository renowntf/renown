import Image from "next/image";
import type { CSSProperties } from "react";

import { JoinSteps, PlayOrEnlistLink } from "@/components/enlist-cta";
import { FINE_PRINT, LOCALS, QUEUES } from "./aot-facts";
import { expeditionLiveStops, expeditionRouteLine } from "./aot-facts-more";

// Everything after the tour: the robots arriving with TF2's wave bar of the
// locals, where to catch the tour (two tickets), the fine print and how to
// get in.

export function AotArrivals() {
	return (
		<section aria-labelledby="locals-title" className="aot-section aot-arrive">
			<div className="aot-arrive__art">
				<Image
					alt="A crowd of grey robots with glowing eyes marches out of a Mann Co. bomb bay."
					height={690}
					loading="lazy"
					sizes="(max-width: 860px) 94vw, 880px"
					src="/assets/tf2/art/gray-horde.webp"
					width={885}
				/>
				<p aria-hidden className="aot-arrive__stamp">
					Now arriving
				</p>
			</div>
			<div className="aot-arrive__text">
				<p className="aot-kicker">And now</p>
				<h2 className="aot-h2" id="locals-title">
					Meet the locals
				</h2>
				<p>
					The robots you know from the Mann Co. depots made the trip. Giants,
					Medics, Spies, Sentry Busters. The wave bar tells you who is next.
				</p>
				<ul aria-label="Robots you will meet" className="aot-wavebar">
					{LOCALS.map((robot, index) => (
						<li
							data-giant={robot.giant ? "" : undefined}
							data-name={robot.name}
							key={robot.icon}
							style={{ "--i": index } as CSSProperties}
						>
							<Image
								alt={robot.name}
								height={64}
								loading="lazy"
								src={`/assets/renown/robots/${robot.icon}.png`}
								unoptimized
								width={64}
							/>
						</li>
					))}
				</ul>
			</div>
		</section>
	);
}

/** The two tickets. `liveStops` defaults to the Expedition maps that are live. */
export function AotTickets({
	liveStops = expeditionLiveStops(),
}: {
	liveStops?: readonly string[];
} = {}) {
	// Missions runs every stop; Expedition names only its live stops, or has
	// no route line at all.
	const routes = ["All five stops.", expeditionRouteLine(liveStops)];
	return (
		<section
			aria-labelledby="tickets-title"
			className="aot-section aot-tickets"
		>
			<p className="aot-kicker">Where to catch the tour</p>
			<h2 className="aot-h2" id="tickets-title">
				Two ways to Teufort
			</h2>
			<p className="aot-tickets__sub">
				No new mode to pick. Queue for either one and some of your trips go to
				Teufort.
			</p>
			<ul className="aot-tickets__list">
				{QUEUES.map((queue, index) => (
					<li
						className="aot-ticket"
						data-kind={index === 0 ? "red" : "blu"}
						key={queue.name}
					>
						<span className="aot-ticket__admit">Admit one</span>
						<h3>{queue.name}</h3>
						<p>{queue.body}</p>
						{routes[index] ? (
							<p className="aot-ticket__route">{routes[index]}</p>
						) : null}
						<span className="aot-ticket__who">{queue.who}</span>
						<span aria-hidden className="aot-ticket__stub">
							No. {String(index + 1).padStart(4, "0")}
						</span>
					</li>
				))}
			</ul>
		</section>
	);
}

export function AotFinePrint() {
	return (
		<section aria-labelledby="fine-title" className="aot-section aot-fine">
			<h2 className="aot-h2 aot-h2--small" id="fine-title">
				The fine print
			</h2>
			<div className="aot-fine__list">
				{FINE_PRINT.map((item, index) => (
					<details
						className="aot-fine__item motion-details"
						key={item.q}
						open={index === 0}
					>
						<summary>{item.q}</summary>
						<p>{item.a}</p>
					</details>
				))}
			</div>
		</section>
	);
}

export function AotJoin() {
	return (
		<section aria-labelledby="join-title" className="aot-section aot-join">
			<p className="aot-kicker">Your ride is here</p>
			<h2 className="aot-h2" id="join-title">
				Report to Teufort
			</h2>
			<div className="aot-join__steps">
				<JoinSteps />
			</div>
			<PlayOrEnlistLink
				className="aot-btn aot-btn--go"
				enlistLabel="Enlist with Renown"
				playLabel="Play Renown"
			/>
		</section>
	);
}

export function AotFooter() {
	return (
		<footer className="aot-foot">
			<Image
				alt="Attack on Teufort"
				className="aot-foot__logo"
				height={645}
				loading="lazy"
				src="/assets/aot/logo/aot-logo.svg"
				unoptimized
				width={1600}
			/>
			<p>
				Attack on Teufort and Renown are fan projects and are not affiliated
				with Valve Corporation. Team Fortress, the Team Fortress logo and all
				related art are trademarks of Valve Corporation.
			</p>
		</footer>
	);
}
