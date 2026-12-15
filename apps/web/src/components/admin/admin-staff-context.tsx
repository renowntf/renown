"use client";

// The staff session the portal's shell read (admin-shell.tsx), for the
// pages inside it, and each page's own check: a page outside the role's
// areas shows the site's not-found view, as /admin does for everyone else.

import type { StaffMe, StaffRole } from "@renown/game-data";
import { notFound } from "next/navigation";
import { createContext, type ReactNode, useContext } from "react";

import { type AdminPageId, adminPage, mayOpenPage } from "./admin-pages";

export const StaffContext = createContext<StaffMe | null>(null);

/** The staff session; null outside the portal's shell. */
export function useStaff(): StaffMe | null {
	return useContext(StaffContext);
}

const ROLE_LABEL: Readonly<Record<StaffRole, string>> = {
	admin: "Admin",
	mod: "Mod",
};

/** A role as a tag (admin-portal.css): an admin on red, a mod on blu. */
export function RoleTag({ role }: Readonly<{ role: StaffRole }>) {
	return (
		<span className="rn-tag rn-staff__role" data-role={role}>
			{ROLE_LABEL[role]}
		</span>
	);
}

/** One page of the portal, under its heading. */
export function AdminPageFrame({
	children,
	page: id,
}: Readonly<{ children: ReactNode; page: AdminPageId }>) {
	const me = useStaff();
	const page = adminPage(id);
	if (!mayOpenPage(me, page)) {
		notFound();
	}
	return (
		<div className="rn-staff__page" data-testid={`admin-page-${id}`}>
			<header className="rn-staff__head">
				<h1>{page.title}</h1>
			</header>
			{children}
		</div>
	);
}
