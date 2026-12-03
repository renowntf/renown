"use client";

// Admin's enlistment list: who signed up before the servers open, by region
// and day, with the notice list as CSV. The panel stays away when the answer
// is missing: an older API, or an account without the admin role.

import { env } from "@renown/env/web";
import { useEffect, useState } from "react";

import { ENLIST_REGIONS } from "@/components/enlistment";

import "../../styles/enlist.css";

/** What the API counts on the enlistment list. */
type EnlistmentSummary = {
	byDay: { count: number; day: string }[];
	byRegion: Record<string, number>;
	total: number;
	withEmail: number;
	withSteam: number;
};

export function AdminEnlistments() {
	const [enlistments, setEnlistments] = useState<EnlistmentSummary | null>(
		null
	);

	useEffect(() => {
		const controller = new AbortController();
		fetch(
			new URL("/api/renown/admin/enlistments", env.NEXT_PUBLIC_SERVER_URL),
			{
				credentials: "include",
				signal: controller.signal,
			}
		)
			.then(async (response) => {
				const summary = response.ok
					? ((await response.json()) as Partial<EnlistmentSummary>)
					: null;
				if (
					summary &&
					typeof summary.total === "number" &&
					summary.byRegion &&
					Array.isArray(summary.byDay)
				) {
					setEnlistments(summary as EnlistmentSummary);
				}
			})
			.catch(() => undefined);
		return () => controller.abort();
	}, []);

	if (!enlistments) {
		return null;
	}
	return (
		<section className="rn-panel admin-section">
			<div className="admin-section__heading">
				<div>
					<p className="rn-eyebrow">Before the servers open</p>
					<h2>Enlistment list</h2>
				</div>
				<a
					className="rn-btn rn-btn--sm"
					href={new URL(
						"/api/renown/admin/enlistments?format=csv",
						env.NEXT_PUBLIC_SERVER_URL
					).toString()}
				>
					Notice list (CSV)
				</a>
			</div>
			<ul className="admin-enlist">
				<li>
					<b>{enlistments.total}</b>Enlisted
				</li>
				<li>
					<b>{enlistments.withSteam}</b>With Steam
				</li>
				<li>
					<b>{enlistments.withEmail}</b>Want an email
				</li>
				<li>
					<b>{enlistments.byDay.at(-1)?.count ?? 0}</b>Today (UTC)
				</li>
				{ENLIST_REGIONS.map((region) => (
					<li key={region.id}>
						<b>{enlistments.byRegion[region.id] ?? 0}</b>
						{region.label}
					</li>
				))}
				<li>
					<b>{enlistments.byRegion.unset ?? 0}</b>No region yet
				</li>
			</ul>
		</section>
	);
}
