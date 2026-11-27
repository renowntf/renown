import type { Metadata } from "next";
import { Geist } from "next/font/google";

import "../index.css";
import "../styles/play.css";
import "../styles/views.css";
import Providers from "@/components/providers";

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

export default function RootLayout({
	children,
}: Readonly<{
	children: React.ReactNode;
}>) {
	return (
		<html lang="en" suppressHydrationWarning>
			<body className={`${geistSans.variable} antialiased`}>
				<Providers>{children}</Providers>
			</body>
		</html>
	);
}
