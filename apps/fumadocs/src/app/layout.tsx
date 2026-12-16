import { RootProvider } from "fumadocs-ui/provider/next";
import type { Metadata, Viewport } from "next";

import { NoDrag } from "@/components/no-drag";
import DocsSearch from "@/components/search";
import { SeasonDress } from "@/components/season-dress";
import { SEASON_DRESS_SCRIPT } from "@/lib/season";
import { appName, siteUrl } from "@/lib/shared";

import "./global.css";
// The picture zoom is part of every manual page. Asked for here, its few rules
// join the site stylesheet instead of being preloaded apart and unused on home.
import "fumadocs-ui/components/image-zoom2.css";

export const metadata: Metadata = {
	applicationName: appName,
	description:
		"The Renown field manual: how co-op Mann vs. Machine on renown.tf works, from playlists and contracts to levels, the season pass and items.",
	icons: {
		apple: "/icons/apple-icon-180.png",
		icon: "/icons/favicon-196.png",
	},
	metadataBase: new URL(siteUrl),
	// A fallback card for any page without its own, such as a 404.
	openGraph: {
		images: [{ height: 630, url: "/og/docs/image.png", width: 1200 }],
		locale: "en_US",
		siteName: appName,
		type: "website",
	},
	title: {
		default: "Field manual | Renown",
		template: "%s | Renown field manual",
	},
	twitter: {
		card: "summary_large_image",
		images: ["/og/docs/image.png"],
	},
};

/** Tints the browser bar like renown.tf. */
export const viewport: Viewport = {
	colorScheme: "dark",
	themeColor: "#1b1715",
};

export default function Layout({ children }: LayoutProps<"/">) {
	return (
		<html className="dark" lang="en" suppressHydrationWarning>
			<head>
				{/* The season's dress (Smissmas), set before the first paint. */}
				<script>{SEASON_DRESS_SCRIPT}</script>
				{/* The TF2 faces draw the header on first paint. */}
				<link
					as="font"
					crossOrigin=""
					href="/fonts/tf2-build.woff2"
					rel="preload"
					type="font/woff2"
				/>
				<link
					as="font"
					crossOrigin=""
					href="/fonts/tf2-secondary.woff2"
					rel="preload"
					type="font/woff2"
				/>
				{/* Page views go to our own Plausible (data.amajor.ai): no cookies, live site only. */}
				{process.env.NODE_ENV === "production" && (
					<script
						data-domain="docs.renown.tf"
						defer
						src="https://data.amajor.ai/js/script.outbound-links.js"
					/>
				)}
			</head>
			<body className="flex min-h-screen flex-col">
				<SeasonDress />
				<NoDrag />
				{/* renown.tf is dark only, so the docs are too. */}
				<RootProvider
					search={{ SearchDialog: DocsSearch }}
					theme={{
						defaultTheme: "dark",
						enableSystem: false,
						forcedTheme: "dark",
						hotKey: false,
					}}
				>
					{children}
				</RootProvider>
			</body>
		</html>
	);
}
