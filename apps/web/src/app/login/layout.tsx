import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta, sectionTitle } from "@/lib/site";

const TITLE = "Sign in";

const meta = pageMeta({
	description: "Sign in to Renown with Steam.",
	noIndex: true,
	path: "/login",
	title: TITLE,
});

export const metadata: Metadata = { ...meta, title: sectionTitle(TITLE) };

export default function LoginLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
