"use client";

// The enlistment list at the foot of the admin Overview: who signed up before
// the servers open, by region and day, with the notice list as CSV.

import { env } from "@renown/env/web";

import { ENLIST_REGIONS } from "@/components/enlistment";

import { LoadFailed, LoadWait } from "./admin-wait";
import { useAdminRead } from "./use-admin-read";

import "../../styles/enlist.css";

/** What the API counts on the enlistment list. */
type EnlistmentSummary = {
	byDay: { count: number; day: string }[];
	byRegion: Record<string, number>;
	total: number;
	withEmail: number;
	withSteam: number;
};

function parseSummary(value: unknown): EnlistmentSummary | null {
	const summary = value as Partial<EnlistmentSummary> | null;
	return typeof summary?.total === "number" &&
		summary.byRegion &&
		Array.isArray(summary.byDay)
		? (summary as EnlistmentSummary)
		: null;
}

export function AdminEnlistments() {
	const {
		data: enlistments,
		failed,
		reload,
	} = useAdminRead("/api/renown/admin/enlistments", parseSummary);
	if (!enlistments) {
		return failed ? <LoadFailed onRetry={reload} /> : <LoadWait />;
	}
	return (
		<section className="rn-panel admin-section" id="enlistment-list">
			<div className="admin-section__heading">
				<div>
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
