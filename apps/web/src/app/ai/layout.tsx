import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
	title: "AI",
};

export default function AiLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
