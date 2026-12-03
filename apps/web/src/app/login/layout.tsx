import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Sign in to Renown with Steam.",
	noIndex: true,
	path: "/login",
	title: "Sign in",
});

export default function LoginLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
