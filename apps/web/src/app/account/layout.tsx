import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta, sectionTitle } from "@/lib/site";

const TITLE = "Account";

const meta = pageMeta({
	description: "How your Renown account signs in: email and Steam.",
	noIndex: true,
	path: "/account",
	title: TITLE,
});

export const metadata: Metadata = { ...meta, title: sectionTitle(TITLE) };

export default function AccountLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
