"use client";

// /admin/team: who holds admin or mod, and the log of mod changes. Only an
// admin opens it, and the API checks that again on every call: an admin
// makes a merc with a site account a mod, or takes mod back, each after a
// confirm step, and the log says who changed whom.

import {
	type AdminPlayer,
	parseTeamAnswer,
	TEAM_ACTION_LABELS,
	type TeamAnswer,
} from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { adminRead, adminWrite, formatWhen } from "./admin-api";
import {
	PlayerResults,
	PlayerSearchForm,
	usePlayerSearch,
} from "./admin-players";
import { useStaff } from "./admin-staff-context";

const ROLE_LABEL = { admin: "Admin", mod: "Mod" } as const;

/** A button that asks once more before it acts. */
function ConfirmButton({
	label,
	onConfirm,
	question,
	tone,
}: Readonly<{
	label: string;
	onConfirm: () => Promise<void>;
	question: string;
	tone: "go" | "red";
}>) {
	const [asking, setAsking] = useState(false);
	const [busy, setBusy] = useState(false);
	if (!asking) {
		return (
			<button
				className="rn-btn rn-btn--sm"
				onClick={() => setAsking(true)}
				type="button"
			>
				{label}
			</button>
		);
	}
	return (
		<span className="rn-staff__confirm" role="group">
			<span>{question}</span>
			<button
				className={`rn-btn rn-btn--sm rn-btn--${tone}`}
				disabled={busy}
				onClick={async () => {
					setBusy(true);
					await onConfirm();
					setBusy(false);
					setAsking(false);
				}}
				type="button"
			>
				Yes, {label.toLowerCase()}
			</button>
			<button
				className="rn-btn rn-btn--sm"
				disabled={busy}
				onClick={() => setAsking(false)}
				type="button"
			>
				Cancel
			</button>
		</span>
	);
}

function useTeam() {
	const [team, setTeam] = useState<
		{ data: TeamAnswer } | { error: string } | null
	>(null);
	const load = useCallback((signal?: AbortSignal) => {
		adminRead("/api/renown/admin/team", parseTeamAnswer, signal).then(
			(next) => {
				if (!signal?.aborted) {
					setTeam(next);
				}
			}
		);
	}, []);
	useEffect(() => {
		const controller = new AbortController();
		load(controller.signal);
		return () => controller.abort();
	}, [load]);
	return { reload: () => load(), team };
}

export function AdminTeamPage() {
	const me = useStaff();
	const { reload, team } = useTeam();
	const [query, setQuery] = useState("");
	const search = usePlayerSearch(query);
	const [message, setMessage] = useState<string | null>(null);

	const change = async (userId: string, name: string, role: "mod" | null) => {
		const error = await adminWrite(
			`/api/renown/admin/team/${encodeURIComponent(userId)}/role`,
			{ role }
		);
		setMessage(
			error ?? (role ? `${name} is a mod now.` : `${name} is no longer a mod.`)
		);
		reload();
		if (query) {
			// The rows show the new role.
			setQuery("");
		}
	};

	const grantAction = (player: AdminPlayer) =>
		player.userId && !player.role && player.userId !== me?.id ? (
			<ConfirmButton
				label="Make mod"
				onConfirm={() => change(player.userId as string, player.name, "mod")}
				question={`Make ${player.name} a mod?`}
				tone="go"
			/>
		) : null;

	if (!team) {
		return null;
	}
	if ("error" in team) {
		return (
			<section className="rn-panel admin-section rn-staff__failed">
				<p role="alert">The team did not load: {team.error}.</p>
				<button className="rn-btn rn-btn--sm" onClick={reload} type="button">
					Try again
				</button>
			</section>
		);
	}
	const { log, members } = team.data;
	return (
		<>
			{message ? (
				<p className="rn-staff__notice" role="status">
					{message}
				</p>
			) : null}
			<section className="rn-panel admin-section" data-testid="admin-team">
				<div className="admin-section__heading">
					<div>
						<p className="rn-eyebrow">Staff</p>
						<h2>Admins and mods</h2>
					</div>
					<span>{members.length} on the team</span>
				</div>
				<ul className="rn-staff__rows">
					{members.map((member) => (
						<li key={member.userId}>
							<span className="rn-tag">{ROLE_LABEL[member.role]}</span>
							<strong>{member.name}</strong>
							{member.steamId ? <span>{member.steamId}</span> : null}
							{member.role === "mod" ? (
								<ConfirmButton
									label="Take back mod"
									onConfirm={() => change(member.userId, member.name, null)}
									question={`Take mod back from ${member.name}?`}
									tone="red"
								/>
							) : null}
						</li>
					))}
				</ul>
			</section>
			<section className="rn-panel admin-section">
				<div className="admin-section__heading">
					<div>
						<p className="rn-eyebrow">Add a mod</p>
						<h2>Find a merc</h2>
					</div>
				</div>
				<p className="admin-section__note">
					Mods use chat moderation, reports, trace, match ratings and player
					lookup. They cannot change the season, servers or the team.
				</p>
				<PlayerSearchForm
					initial={query}
					label="Steam ID or name"
					onSearch={setQuery}
				/>
				<PlayerResults action={grantAction} search={search} />
			</section>
			<section className="rn-panel admin-section" data-testid="admin-team-log">
				<div className="admin-section__heading">
					<div>
						<p className="rn-eyebrow">Log</p>
						<h2>Role changes</h2>
					</div>
				</div>
				{log.length > 0 ? (
					<ul className="rn-staff__rows">
						{log.map((entry) => (
							<li key={entry.id}>
								<strong>{TEAM_ACTION_LABELS[entry.action]}</strong>
								<span>{entry.target.name}</span>
								<span>by {entry.by.name}</span>
								<time dateTime={entry.at}>{formatWhen(entry.at)}</time>
							</li>
						))}
					</ul>
				) : (
					<p className="admin-section__note">No role change yet.</p>
				)}
			</section>
		</>
	);
}
