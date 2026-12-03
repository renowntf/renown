import type { Metadata } from "next";
import type { ReactNode } from "react";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Renown admin.",
	noIndex: true,
	path: "/admin",
	title: "Admin",
});

export default function AdminLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
