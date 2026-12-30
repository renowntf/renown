"use client";

// /admin/applications: who wants to be a moderator or a creator, in the
// shared review queue. Accepting gives no rights: an admin makes somebody a
// mod by hand on Players, which each accepted moderator's row opens.

import {
	APPLICATION_ROLE_INFO,
	type ApplicationCheck,
	parseStaffApplications,
	type StaffApplication,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";

import { Facts } from "./admin-rows";
import { type ReviewPage, ReviewQueue } from "./review-queue";

function parsePage(value: unknown): ReviewPage<StaffApplication> | null {
	const answer = parseStaffApplications(value);
	return (
		answer && {
			items: answer.applications,
			next: answer.next,
			waiting: answer.waiting,
		}
	);
}

/** A need as staff read it: the number when it was sent. */
function factOf({ have, key, need }: ApplicationCheck): string {
	if (key === "hours") {
		return `${have} h played`;
	}
	return key === "account"
		? `account ${have} days old`
		: `no ban in ${need} days`;
}

function linksOf(item: StaffApplication) {
	return (
		<Link
			className="rn-btn rn-btn--sm"
			href={`/admin/players?q=${item.steamId}` as Route}
		>
			Open player
		</Link>
	);
}

export function AdminApplicationsPage() {
	return (
		<ReviewQueue
			acceptNote="They are told at once. It gives no staff rights: an admin makes a mod by hand on Players."
			closed="An admin answers this one. Nobody answers their own."
			links={linksOf}
			parse={parsePage}
			path="/api/renown/admin/applications"
			tag={(item) => APPLICATION_ROLE_INFO[item.role].label}
			title="Applications"
		>
			{(item) => (
				<>
					<p className="rn-staff__said">{item.text}</p>
					{item.work ? (
						<p className="rn-staff__note">
							<a
								href={item.work}
								rel="noopener noreferrer nofollow"
								target="_blank"
							>
								{item.work}
							</a>
						</p>
					) : null}
					<Facts facts={item.checks.map(factOf)} />
				</>
			)}
		</ReviewQueue>
	);
}
