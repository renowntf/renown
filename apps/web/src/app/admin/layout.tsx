import type { Metadata } from "next";
import type { ReactNode } from "react";

import { AdminPortal } from "@/components/admin/admin-portal";
import { pageMeta } from "@/lib/site";

export const metadata: Metadata = pageMeta({
	description: "Renown admin.",
	noIndex: true,
	path: "/admin",
	title: "Admin",
});

// Every page under /admin opens inside the portal's gate and shell
// (components/admin/admin-portal.tsx): a visitor without a staff role gets
// the not-found view and none of the pages.
export default function AdminLayout({
	children,
}: Readonly<{
	children: ReactNode;
}>) {
	return <AdminPortal>{children}</AdminPortal>;
}
