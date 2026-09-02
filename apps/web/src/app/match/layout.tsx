import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
	title: "Match",
};

export default function MatchLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
