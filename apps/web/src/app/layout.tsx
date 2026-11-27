import type { Metadata } from "next";
import { Geist, Geist_Mono, Roboto_Condensed } from "next/font/google";

import "../index.css";
import "../playlist-picker.css";
import Providers from "@/components/providers";

const geistSans = Geist({
	subsets: ["latin"],
	variable: "--font-geist-sans",
});

const geistMono = Geist_Mono({
	subsets: ["latin"],
	variable: "--font-geist-mono",
});

const tf2Display = Roboto_Condensed({
	subsets: ["latin"],
	variable: "--font-tf2",
	weight: ["400", "500", "700"],
});

export const metadata: Metadata = {
	description:
		"A TF2-inspired co-op portal for Missions, endless Expeditions, and AOT routes inside both queues.",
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
			<body
				className={`${geistSans.variable} ${geistMono.variable} ${tf2Display.variable} antialiased`}
			>
				<Providers>{children}</Providers>
			</body>
		</html>
	);
}
