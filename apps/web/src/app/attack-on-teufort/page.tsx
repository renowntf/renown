import type { Metadata, Viewport } from "next";
import { AotBehind, AotMustDos } from "@/components/aot-site/aot-behind";
import { AotCharged } from "@/components/aot-site/aot-charged";
import { AotDialogSupport } from "@/components/aot-site/aot-dialog-support";
import {
	AotArrivals,
	AotFinePrint,
	AotFooter,
	AotHostNote,
	AotJoin,
	AotTickets,
} from "@/components/aot-site/aot-extras";
import { AotHero, AotTopBar } from "@/components/aot-site/aot-hero";
import { AotTour } from "@/components/aot-site/aot-tour";
import { BreadcrumbJsonLd } from "@/components/json-ld";
import { pageMeta } from "@/lib/site";

import "../../styles/aot-site.css";

// The Attack on Teufort minisite, in the shape of Valve's update minisites:
// a postcard title, a visitor's guide with numbered stops down a route, "watch
// out for" panels, then the rules, where to catch it and how to get in.
// Parts live in components/aot-site; words and facts in aot-facts.ts.

export const metadata: Metadata = {
	...pageMeta({
		description:
			"Attack on Teufort: Mann vs. Machine on the TF2 maps you know. 2Fort, Badlands, Foundry, Viaduct and Upward, inside Renown's Missions and Expeditions.",
		path: "/attack-on-teufort",
		title: "Attack on Teufort",
	}),
	icons: {
		apple: "/assets/aot/logo/aot-avatar-180.png",
		icon: [
			{ type: "image/svg+xml", url: "/assets/aot/logo/aot-icon.svg" },
			{
				sizes: "32x32",
				type: "image/png",
				url: "/assets/aot/logo/aot-mark-32.png",
			},
		],
	},
};

/** Day and night both: the browser bar and built-in controls follow. */
export const viewport: Viewport = {
	colorScheme: "light dark",
	themeColor: [
		{ color: "#ead9b3", media: "(prefers-color-scheme: light)" },
		{ color: "#16212a", media: "(prefers-color-scheme: dark)" },
	],
};

export default function AttackOnTeufortPage() {
	return (
		<div className="aot">
			<a className="aot-skip" href="#tour">
				Skip to the tour
			</a>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: "Attack on Teufort", path: "/attack-on-teufort" },
				]}
			/>
			<header>
				<AotTopBar />
				<AotHero />
			</header>
			<main>
				<AotTour />
				<AotCharged />
				<AotArrivals />
				<AotBehind />
				<AotMustDos />
				<AotTickets />
				<AotHostNote />
				<AotFinePrint />
				<AotJoin />
			</main>
			<AotFooter />
			<AotDialogSupport />
		</div>
	);
}
