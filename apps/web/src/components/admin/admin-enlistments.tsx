"use client";

// The enlistment list at the foot of the admin Overview: who signed up before
// the servers open, by region and day, with the notice list as CSV.

import { useState } from "react";

import { DownloadButton } from "@/components/download-button";
import { ENLIST_REGIONS } from "@/components/enlistment";
import { readWithProgress, saveBlob } from "@/lib/download-file";
import { reachRenown } from "@/lib/offline";
import { steppedFetch } from "@/lib/second-step";

import { adminUrl } from "./admin-api";
import { LoadFailed, LoadWait, Refused } from "./admin-wait";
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

/** Fetches the notice list and saves it. It holds player data, so the API
 * wants it confirmed first. */
async function saveNoticeList(report: (progress: number) => void) {
	const response = await reachRenown(() =>
		steppedFetch(adminUrl("/api/renown/admin/enlistments?format=csv"), {
			cache: "no-store",
			credentials: "include",
		})
	);
	if (!response.ok) {
		const body = (await response.json().catch(() => null)) as {
			error?: unknown;
		} | null;
		throw new Error(
			typeof body?.error === "string"
				? body.error
				: `The API answered ${response.status}`
		);
	}
	saveBlob(await readWithProgress(response, report), "renown-enlistments.csv");
}

export function AdminEnlistments() {
	const [refusal, setRefusal] = useState<string | null>(null);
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
				<DownloadButton
					className="rn-btn rn-btn--sm"
					label="Notice list (CSV)"
					onDownload={(report) => {
						setRefusal(null);
						return saveNoticeList(report);
					}}
					onError={(error) =>
						setRefusal(
							error instanceof Error ? error.message : "The download failed"
						)
					}
				/>
			</div>
			{refusal ? <Refused text={refusal} /> : null}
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
