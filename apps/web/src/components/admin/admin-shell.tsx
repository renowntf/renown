"use client";

// The admin portal's frame (admin-portal.css): the site's own top bar (the
// logo, the main tabs out to the game's screens, who is signed in and the
// system menu), the side nav grouped by job on desktop and iPad, and on a
// phone the site's section bar under the thumb, whose More sheet holds the
// pages that do not fit (at most half the screen tall).

import type { StaffMe } from "@renown/game-data";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { type ReactNode, useState } from "react";

import { SectionTabBar } from "@/components/nav/section-tab-bar";
import { TAB_ROUTES } from "@/components/portal/portal-routes";
import { SystemMenu } from "@/components/shell/lazy-overlays";
import { RosetteMark } from "@/components/shell/rosette-mark";
import { MainTabs } from "@/components/shell/shell-tabs";
import { SystemMenuButton } from "@/components/shell/system-menu-button";
import { authClient } from "@/lib/auth-client";

import { type AdminPage, groupsFor, pageAt } from "./admin-pages";
import { RoleTag } from "./admin-staff-context";

import "../../styles/admin-portal.css";

function SideNav({
	current,
	me,
}: Readonly<{ current: AdminPage | null; me: StaffMe }>) {
	return (
		<nav aria-label="Admin" className="rn-staff__nav">
			{groupsFor(me).map((group) => (
				<section className="rn-staff__group" key={group.area}>
					{/* A group of one page is its own heading. */}
					{group.pages.length > 1 ? <h2>{group.label}</h2> : null}
					<ul>
						{group.pages.map((page) => (
							<li key={page.id}>
								<Link
									aria-current={page.id === current?.id ? "page" : undefined}
									data-testid={`admin-nav-${page.id}`}
									href={page.href}
								>
									<span className="rn-staff__icon">{page.icon}</span>
									{page.title}
								</Link>
							</li>
						))}
					</ul>
				</section>
			))}
		</nav>
	);
}

export function AdminShell({
	children,
	me,
}: Readonly<{ children: ReactNode; me: StaffMe }>) {
	const router = useRouter();
	const current = pageAt(usePathname());
	const [menuOpen, setMenuOpen] = useState(false);
	const pages = groupsFor(me).flatMap((group) => group.pages);
	return (
		<div className="rn-app rn-staff">
			<header className="rn-mast rn-staff__mast">
				<Link aria-label="Renown, back to Play" className="rn-logo" href="/">
					<RosetteMark className="rn-logo__mark" outlined />
					<span className="rn-logo__kicker">Staff room</span>
					<span className="rn-logo__word">
						Renown<b>.tf</b>
					</span>
				</Link>
				<MainTabs
					authenticated
					live={false}
					onOpen={(tab) => router.push(TAB_ROUTES[tab])}
					openContracts={0}
					passLevel={null}
					tab={null}
					tradesWaiting={0}
				/>
				<span className="rn-staff__who" data-testid="admin-who">
					<RoleTag role={me.role} />
					<b>{me.name || "Staff"}</b>
				</span>
				<SystemMenuButton onOpen={() => setMenuOpen(true)} />
			</header>
			<div className="rn-staff__body">
				<SideNav current={current} me={me} />
				<main className="rn-staff__main rn-admin">{children}</main>
			</div>
			<SectionTabBar
				activeId={current?.id ?? null}
				label="Admin pages"
				onSelect={(id) => {
					const page = pages.find((entry) => entry.id === id);
					if (page) {
						router.push(page.href);
					}
				}}
				tabs={pages.map((page) => ({
					...page,
					// The More sheet's longer name, when it is more than one word.
					title: page.title.includes(" ") ? page.title : page.label,
				}))}
			/>
			{menuOpen ? (
				<SystemMenu
					onClose={() => setMenuOpen(false)}
					onSignOut={() =>
						authClient.signOut({
							fetchOptions: { onSuccess: () => window.location.assign("/") },
						})
					}
				/>
			) : null}
		</div>
	);
}
