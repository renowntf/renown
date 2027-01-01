import { env } from "@renown/env/web";
import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";

// Only what every page draws. A screen's own sheet is imported by its
// component, so no other page waits for it (styles/layout-sheets.test.ts).
import "../index.css";
import "../styles/shell.css";
import "../styles/play.css";
import "../styles/views.css";
import "../styles/cut.css";
import "../styles/shapes.css";
import "../styles/tf-backpack-art.css";
import "../styles/contracts.css";
import "../styles/live/lamp.css";
import "../styles/book/service-medals.css";
import "../styles/map-profile/link.css";
import "../styles/rotation.css";
import "../styles/purchase/shared-names.css";
import "../styles/phone.css";
import "../styles/locker.css";
import "../styles/cosmetics.css";
import "../styles/squad.css";
import "../styles/phone-pass.css";
import "../styles/tablet-pass.css";
import { FreshBuild } from "@/components/fresh-build";
import { SiteJsonLd } from "@/components/json-ld";
import { LowPerfMark } from "@/components/low-perf-mark";
import { NoDrag } from "@/components/no-drag";
import { titanPromoClosedScript } from "@/components/notifications/titan-promo-data";
import Providers from "@/components/providers";
import { SeasonalEffects } from "@/components/seasonal-effects";
import { ServiceWorker } from "@/components/service-worker";
import { BUILD_ID, versioned } from "@/lib/build-id";
import { earlySessionScript } from "@/lib/early-session";
import { earlyTapScript } from "@/lib/early-tap";
import { lowPerfBootScript } from "@/lib/low-perf/boot-script";
import { mercBootScript } from "@/lib/merc-mark";
import { quietAnimationsScript } from "@/lib/quiet-animations";
import { seasonBootScript } from "@/lib/season-boot-script";
import {
	SITE_DESCRIPTION,
	SITE_KEYWORDS,
	SITE_NAME,
	SITE_URL,
} from "@/lib/site";
import { staleCodeGuardScript } from "@/lib/stale-code-guard";

const API_ORIGIN = new URL(env.NEXT_PUBLIC_SERVER_URL).origin;

// Only the brand and update pages are set in it, so no page asks for it ahead
// of its own art: a page that draws it still fetches it by itself.
const geistSans = Geist({
	preload: false,
	subsets: ["latin"],
	variable: "--font-geist-sans",
});

// Site ownership tokens for Google Search Console and Bing Webmaster Tools.
// Each tag is printed only when its variable is set.
const GOOGLE_VERIFICATION = process.env.NEXT_PUBLIC_GOOGLE_SITE_VERIFICATION;
const BING_VERIFICATION = process.env.NEXT_PUBLIC_BING_SITE_VERIFICATION;
const verification: Metadata["verification"] = {
	...(GOOGLE_VERIFICATION ? { google: GOOGLE_VERIFICATION } : {}),
	...(BING_VERIFICATION
		? { other: { "msvalidate.01": BING_VERIFICATION } }
		: {}),
};

export const metadata: Metadata = {
	alternates: { canonical: "/" },
	appleWebApp: { capable: true, title: SITE_NAME },
	applicationName: SITE_NAME,
	authors: [{ name: SITE_NAME, url: SITE_URL }],
	category: "games",
	creator: SITE_NAME,
	description: SITE_DESCRIPTION,
	formatDetection: { address: false, email: false, telephone: false },
	// The build in the URL: a browser asks again after every deploy instead
	// of keeping last deploy's icon (src/lib/build-id.ts).
	icons: {
		apple: versioned("/icons/apple-icon-180.png"),
		icon: versioned("/icons/favicon-196.png"),
	},
	keywords: SITE_KEYWORDS,
	metadataBase: new URL(SITE_URL),
	openGraph: {
		description: SITE_DESCRIPTION,
		locale: "en_US",
		siteName: SITE_NAME,
		title: SITE_NAME,
		type: "website",
		url: "/",
	},
	// The build of this page, the one /version.json answers when it is the
	// deployed one (src/lib/build-id.ts).
	other: { "renown-build": BUILD_ID },
	publisher: SITE_NAME,
	robots: {
		follow: true,
		googleBot: {
			follow: true,
			index: true,
			"max-image-preview": "large",
			"max-snippet": -1,
			"max-video-preview": -1,
		},
		index: true,
	},
	title: {
		default: SITE_NAME,
		template: `%s | ${SITE_NAME}`,
	},
	twitter: {
		card: "summary_large_image",
		description: SITE_DESCRIPTION,
		title: SITE_NAME,
	},
	...(GOOGLE_VERIFICATION || BING_VERIFICATION ? { verification } : {}),
};

/** Lets the phone tab bar clear the home indicator, and tints the browser bar. */
export const viewport: Viewport = {
	themeColor: "#1b1715",
	viewportFit: "cover",
};

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<head>
				{/* First in the page: code of a build that is gone loads the page
				    again, three times at most (src/lib/stale-code-guard.ts). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, the build id escaped
					dangerouslySetInnerHTML={{ __html: staleCodeGuardScript(BUILD_ID) }}
				/>
				{/* Snow and other endless animations run without waking the page's
				    main thread (src/lib/quiet-animations.ts). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, a fixed name
					dangerouslySetInnerHTML={{ __html: quietAnimationsScript() }}
				/>
				{/* A button pressed before the site's code is in lights up and is
				    pressed once the page wakes (src/lib/early-tap.ts). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, a fixed name
					dangerouslySetInnerHTML={{ __html: earlyTapScript() }}
				/>
				{/* A Titan.TF strip closed in this browser stays out of the first
				    paint (titan-promo.css). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, a fixed key
					dangerouslySetInnerHTML={{ __html: titanPromoClosedScript() }}
				/>
				{/* Low performance mode, chosen or detected, marks <html> before the
				    first paint, so no heavy effect starts (low-perf.css). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, fixed keys
					dangerouslySetInnerHTML={{ __html: lowPerfBootScript() }}
				/>
				{/* The season's dress marks <html> before the first paint too, so
				    the festive rules do not move the page as its code loads
				    (src/lib/season-boot-script.ts). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, fixed theme ids
					dangerouslySetInnerHTML={{ __html: seasonBootScript() }}
				/>
				{/* A merc who was signed in here last marks <html>, so the first paint
				    leaves out the sign-in strip (src/lib/merc-mark.ts). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, a fixed key
					dangerouslySetInnerHTML={{ __html: mercBootScript() }}
				/>
				{/* That merc's session is asked for now, not once all of the code
				    is in (src/lib/early-session.ts). */}
				<script
					// biome-ignore lint/security/noDangerouslySetInnerHtml: our own code, fixed addresses of our API
					dangerouslySetInnerHTML={{
						__html: earlySessionScript(env.NEXT_PUBLIC_SERVER_URL),
					}}
				/>
				{/* Every page asks the API as its code loads, so the connection is
				    opened now. No crossOrigin: those requests carry the session
				    cookie, and a connection opened without it is not reused. */}
				<link href={API_ORIGIN} rel="preconnect" />
				{/* The two TF2 faces every screen is lettered in, asked for with
				    the stylesheets, so they are in before the first paint and the
				    text does not change size under the reader (fonts.css). */}
				<link
					as="font"
					crossOrigin="anonymous"
					href="/assets/tf2/tf2-build-latin.woff2"
					rel="preload"
					type="font/woff2"
				/>
				<link
					as="font"
					crossOrigin="anonymous"
					href="/assets/tf2/tf2-secondary-latin.woff2"
					rel="preload"
					type="font/woff2"
				/>
				{/* The visit counter waits its turn behind the styles and the
				    first picture. next/script asks for it ahead of them. */}
				{process.env.NODE_ENV === "production" && (
					<script
						async
						data-domain="renown.tf"
						fetchPriority="low"
						src="https://data.amajor.ai/js/script.outbound-links.js"
					/>
				)}
			</head>
			<body className={`${geistSans.variable} antialiased`}>
				<Providers>{children}</Providers>
				<ServiceWorker />
				<FreshBuild />
				<NoDrag />
				<LowPerfMark />
				<SeasonalEffects />
				<SiteJsonLd />
			</body>
		</html>
	);
}
