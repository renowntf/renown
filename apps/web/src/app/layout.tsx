import type { Metadata, Viewport } from "next";
import { Geist } from "next/font/google";

import "../index.css";
import "../styles/play.css";
import "../styles/views.css";
import "../styles/cut.css";
import "../styles/shapes.css";
import "../styles/contracts.css";
import "../styles/live.css";
import "../styles/book.css";
import "../styles/robots.css";
import "../styles/achievements.css";
import "../styles/mastery.css";
import "../styles/levels.css";
import "../styles/showcase.css";
import "../styles/trade.css";
import "../styles/debrief.css";
import "../styles/timer.css";
import "../styles/records.css";
import "../styles/map-profile.css";
import "../styles/phone.css";
import Providers from "@/components/providers";
import { ServiceWorker } from "@/components/service-worker";

const geistSans = Geist({
	subsets: ["latin"],
	variable: "--font-geist-sans",
});

export const metadata: Metadata = {
	description:
		"Co-op Mann vs. Machine for Team Fortress 2. Four playlists on one schedule: Missions, Expeditions, Blitz and Elite Ops.",
	icons: {
		apple: "/icons/apple-icon-180.png",
		icon: "/icons/favicon-196.png",
	},
	title: {
		default: "renown.tf",
		template: "renown.tf - %s",
	},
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
			<body className={`${geistSans.variable} antialiased`}>
				<Providers>{children}</Providers>
				<ServiceWorker />
			</body>
		</html>
	);
}
