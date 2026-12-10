import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "How your Renown account signs in: email and Steam.",
	noIndex: true,
	path: "/account",
	title: "Account",
});

export default function AccountLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
