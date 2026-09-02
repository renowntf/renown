import type { Metadata } from "next";
import type { ReactNode } from "react";

export const metadata: Metadata = {
	title: "Login",
};

export default function LoginLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return children;
}
