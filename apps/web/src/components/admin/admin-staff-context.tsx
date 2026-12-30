"use client";

// The staff session the portal's shell read (admin-shell.tsx), for the
// pages inside it, and the frame each page stands in: the area's name and
// its one sentence, the page's own buttons, and the strip of the area's
// pages. A page outside the role's areas shows the site's not-found view,
// as /admin does for everyone else.

import type { StaffMe, StaffRole } from "@renown/game-data";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
	createContext,
	type ReactNode,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";

import { useDesk } from "./admin-desk";
import {
	type AdminGroup,
	type AdminPageId,
	adminPage,
	groupOf,
	mayOpenPage,
} from "./admin-pages";
import { RefreshContext } from "./admin-refresh";
import type { SeasonChanges } from "./season-changes";
import { useSeason } from "./season-store";

export const StaffContext = createContext<StaffMe | null>(null);

/** The staff session; null outside the portal's shell. */
export function useStaff(): StaffMe | null {
	return useContext(StaffContext);
}

const ROLE_LABEL: Readonly<Record<StaffRole, string>> = {
	admin: "Admin",
	mod: "Mod",
};

/** A role as a tag (styles/admin/rows.css): an admin on red, a mod on blu. */
export function RoleTag({ role }: Readonly<{ role: StaffRole }>) {
	return (
		<span className="rn-tag rn-staff__role" data-role={role}>
			{ROLE_LABEL[role]}
		</span>
	);
}

/** The area's pages as file tabs over the first panel, each its own address
 *  (styles/base/strip.css, the Contracts wall's tabs). */
function PageStrip({
	current,
	group,
}: Readonly<{ current: AdminPageId; group: AdminGroup }>) {
	const { overview } = useDesk();
	const { changes } = useSeason();
	const strip = useRef<HTMLElement>(null);
	// On a phone the strip is wider than the screen: the open tab is in sight.
	// biome-ignore lint/correctness/useExhaustiveDependencies: current moves it
	useEffect(() => {
		const wall = strip.current;
		const tab = wall?.querySelector<HTMLElement>('[aria-current="page"]');
		if (wall && tab) {
			// Measured on the screen: offsetLeft counts from the page's edge, not
			// from the strip's, and beside the side menu that is too far.
			const box = tab.getBoundingClientRect();
			wall.scrollLeft +=
				box.left -
				wall.getBoundingClientRect().left -
				(wall.clientWidth - box.width) / 2;
		}
	}, [current]);
	const counts: Partial<Record<AdminPageId, number>> = {
		applications: overview?.applications,
		creators: overview?.submissions,
		muted: overview?.mutes,
		reports: overview?.reports,
	};
	return (
		<nav
			aria-label={`${group.label} pages`}
			className="rn-strip rn-staff__strip"
			ref={strip}
		>
			{group.pages.map((page) => {
				const count = counts[page.id] ?? 0;
				const unsaved = (changes[page.id as keyof SeasonChanges] ?? 0) > 0;
				return (
					<Link
						aria-current={page.id === current ? "page" : undefined}
						className="rn-strip__tab"
						data-sound="tab"
						data-testid={`admin-tab-${page.id}`}
						href={page.href}
						key={page.id}
					>
						{page.label}
						{count > 0 ? <span className="rn-count">{count}</span> : null}
						{unsaved ? (
							<span className="rn-staff__dot">
								<span className="sr-only">not saved</span>
							</span>
						) : null}
					</Link>
				);
			})}
		</nav>
	);
}

/** One page of the portal: its area's heading, the strip, then its panels. */
export function AdminPageFrame({
	children,
	page: id,
	refresh = false,
}: Readonly<{
	children: ReactNode;
	page: AdminPageId;
	/** A Refresh button right of the heading reads the page again. */
	refresh?: boolean;
}>) {
	const me = useStaff();
	const desk = useDesk();
	const [turn, setTurn] = useState(0);
	const page = adminPage(id);
	if (!mayOpenPage(me, page)) {
		notFound();
	}
	const group = groupOf(page);
	const strip = group.pages.length > 1;
	return (
		<div className="rn-staff__page" data-testid={`admin-page-${id}`}>
			<header className="rn-staff__head">
				<div>
					<h1>{group.label}</h1>
					<p>{group.line}</p>
				</div>
				{refresh ? (
					<button
						className="rn-btn rn-btn--sm"
						onClick={() => {
							setTurn(turn + 1);
							desk.refresh();
						}}
						type="button"
					>
						Refresh
					</button>
				) : null}
			</header>
			<div className="rn-staff__sheets" data-strip={strip || undefined}>
				{strip ? <PageStrip current={id} group={group} /> : null}
				<RefreshContext.Provider value={turn}>
					<div className="rn-staff__panels">{children}</div>
				</RefreshContext.Provider>
			</div>
		</div>
	);
}
