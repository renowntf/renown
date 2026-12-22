"use client";

// What stands around every admin page, inside the game's frame
// (admin-frame.tsx): the side menu with one link per area on desktop and
// iPad, the phone bar with the same areas under the thumb, and the one save
// bar of the Season area at the foot of the page column.

import type { StaffMe } from "@renown/game-data";
import Link from "next/link";
import { usePathname } from "next/navigation";
import type { ReactNode } from "react";

import { SectionTabBar } from "@/components/nav/section-tab-bar";
import { screenScrollProps } from "@/components/shell/scroll";
import { useTimeZone } from "@/lib/time-zone/store";

import { formatWhen } from "./admin-api";
import { AdminDeskProvider, useDesk } from "./admin-desk";
import { AdminFrame, useTopOnOpen } from "./admin-frame";
import { type AdminGroup, areaHref, groupsFor, pageAt } from "./admin-pages";
import { RoleTag } from "./admin-staff-context";
import { SeasonSaveBar } from "./season-save-bar";
import { SeasonProvider, useSeason } from "./season-store";

import "../../styles/admin/frame.css";
import "../../styles/admin/pages.css";
import "../../styles/admin/rows.css";

function SideNav({
	area,
	me,
}: Readonly<{ area: AdminGroup["area"] | null; me: StaffMe }>) {
	const waiting = useDesk().overview?.reports ?? 0;
	const groups = groupsFor(me);
	const link = (group: AdminGroup) => (
		<li key={group.area}>
			<Link
				aria-current={group.area === area ? "page" : undefined}
				data-testid={`admin-nav-${group.area}`}
				href={areaHref(group)}
			>
				<span className="rn-staff__icon">{group.icon}</span>
				{group.label}
				{group.area === "moderation" && waiting > 0 ? (
					<span className="rn-count">{waiting}</span>
				) : null}
			</Link>
		</li>
	);
	const adminsOnly = groups.filter((group) => group.adminsOnly);
	return (
		<nav aria-label="Admin" className="rn-staff__nav">
			<div className="rn-staff__who" data-testid="admin-who">
				<b>Admin</b>
				<span>{me.name || "Staff"}</span>
				<RoleTag role={me.role} />
			</div>
			<ul>{groups.filter((group) => !group.adminsOnly).map(link)}</ul>
			{adminsOnly.length > 0 ? (
				<>
					<h2>Admins only</h2>
					<ul>{adminsOnly.map(link)}</ul>
				</>
			) : null}
			<Link className="rn-btn rn-btn--sm rn-staff__back" href="/">
				Back to the game
			</Link>
		</nav>
	);
}

/** The days before the admin pages close to staff without a second step. */
function SetUpNotice({ by }: Readonly<{ by: string }>) {
	const zone = useTimeZone();
	return (
		<div
			className="rn-callout rn-staff__callout"
			data-testid="admin-set-up"
			role="status"
		>
			<strong>
				Set up two-step sign-in by {formatWhen(by, zone)}. The admin pages close
				to you after that until it is on.
			</strong>
			<Link className="rn-btn rn-btn--sm" href="/account/security">
				Set it up
			</Link>
		</div>
	);
}

function Desk({
	children,
	me,
}: Readonly<{ children: ReactNode; me: StaffMe }>) {
	const pathname = usePathname();
	const { leave } = useSeason();
	const area = pageAt(pathname)?.area ?? null;
	const groups = groupsFor(me);
	const scroller = useTopOnOpen(pathname);
	return (
		<AdminFrame onLeave={leave}>
			<div className="rn-page">
				<div className="rn-page__scroll" ref={scroller} {...screenScrollProps}>
					<div className="rn-staff__body">
						<SideNav area={area} me={me} />
						<div className="rn-staff__main rn-admin">
							{me.setUpBy ? <SetUpNotice by={me.setUpBy} /> : null}
							{children}
						</div>
					</div>
				</div>
				{area === "season" ? <SeasonSaveBar /> : null}
			</div>
			<SectionTabBar
				activeId={area}
				label="Admin"
				onSelect={(id) => {
					const group = groups.find((entry) => entry.area === id);
					if (group) {
						leave(areaHref(group));
					}
				}}
				tabs={groups.map((group) => ({
					icon: group.icon,
					id: group.area,
					label: group.label,
				}))}
			/>
		</AdminFrame>
	);
}

export function AdminShell({
	children,
	me,
}: Readonly<{ children: ReactNode; me: StaffMe }>) {
	return (
		<AdminDeskProvider>
			<SeasonProvider me={me}>
				<Desk me={me}>{children}</Desk>
			</SeasonProvider>
		</AdminDeskProvider>
	);
}
