import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
	description:
		"Renown's servers are not open yet. Sign in with Steam to hold your place on the list.",
	title: "Enlist",
};

export default function EnlistLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
