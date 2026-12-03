import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Renown AI.",
	noIndex: true,
	path: "/ai",
	title: "AI",
});

export default function AiLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
