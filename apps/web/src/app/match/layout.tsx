import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "A Renown match.",
	noIndex: true,
	path: "/match",
	title: "Match",
});

export default function MatchLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
