"use client";

// /admin/team: who holds admin or mod and who has two-step sign-in, a search
// to add a mod, a reset for a lost device, and the role changes. Only an
// admin opens it, and the API checks that again on every call.

import {
	type AdminPlayer,
	parseTeamAnswer,
	STAFF_ACTIONS_MAX,
} from "@renown/game-data";
import { useState } from "react";

import { useDesk } from "./admin-desk";
import { RoleRow } from "./admin-log";
import {
	PlayerSearchForm,
	sameSearch,
	usePlayerSearch,
} from "./admin-player-search";
import { PlayerResults } from "./admin-players";
import { Empty, Facts, Row, Rows, StaffFace } from "./admin-rows";
import { RoleTag, useStaff } from "./admin-staff-context";
import { LoadFailed, LoadWait } from "./admin-wait";
import { ListLimit } from "./list-limit";
import { type ModChange, ModRoleSheet } from "./mod-role-sheet";
import { ResetStepSheet } from "./reset-step-sheet";
import { useAdminRead } from "./use-admin-read";

export function AdminTeamPage() {
	const me = useStaff();
	const desk = useDesk();
	const { data, failed, reload } = useAdminRead(
		"/api/renown/admin/team",
		parseTeamAnswer
	);
	const [query, setQuery] = useState("");
	const found = usePlayerSearch(query);
	const [message, setMessage] = useState("");
	const [change, setChange] = useState<ModChange | null>(null);
	const [reset, setReset] = useState<{ name: string; userId: string } | null>(
		null
	);
	/** Closes the sheet and reads again, after Cancel too: a change whose
	 *  answer got lost is made all the same. */
	const close = () => {
		setChange(null);
		setReset(null);
		reload();
		found.reload();
		desk.refresh();
	};
	const finish = (words: string) => {
		setMessage(words);
		close();
	};

	if (!data) {
		return failed ? <LoadFailed onRetry={reload} /> : <LoadWait />;
	}

	const addButton = (player: AdminPlayer) => {
		const { name, userId } = player;
		return userId && !player.role && userId !== me?.id ? (
			<button
				className="rn-btn rn-btn--sm rn-btn--blu"
				onClick={() => setChange({ name, role: "mod", userId })}
				type="button"
			>
				Make mod
			</button>
		) : null;
	};

	return (
		<>
			<section className="rn-panel admin-section" data-testid="admin-team">
				<div className="admin-section__heading">
					<div>
						<h2>Staff</h2>
					</div>
				</div>
				{message ? (
					<p aria-live="polite" className="rn-staff__message" role="status">
						{message}
					</p>
				) : null}
				<Rows>
					{data.members.map((member) => (
						<Row
							buttons={
								<>
									{member.twoStep && member.userId !== me?.id ? (
										<button
											className="rn-btn rn-btn--sm"
											onClick={() => setReset(member)}
											type="button"
										>
											Reset two-step
										</button>
									) : null}
									{member.role === "mod" ? (
										<button
											className="rn-btn rn-btn--sm rn-btn--red"
											onClick={() =>
												setChange({
													name: member.name,
													role: null,
													userId: member.userId,
												})
											}
											type="button"
										>
											Take back mod
										</button>
									) : null}
								</>
							}
							face={<StaffFace image={member.image} />}
							key={member.userId}
						>
							<p className="rn-staff__name">
								{member.name}
								<RoleTag role={member.role} />
							</p>
							<Facts
								facts={[
									member.steamId,
									member.twoStep
										? "Two-step sign-in on"
										: "No two-step sign-in yet",
									member.role === "admin"
										? "Admins are set on the server."
										: null,
								]}
							/>
						</Row>
					))}
				</Rows>
			</section>
			<section className="rn-panel admin-section" data-testid="admin-team-add">
				<div className="admin-section__heading">
					<div>
						<h2>Add a mod</h2>
					</div>
				</div>
				<PlayerSearchForm
					initial={query}
					onSearch={(next) => {
						setQuery(next);
						if (sameSearch(next, query)) {
							found.reload();
						}
					}}
				/>
				<PlayerResults
					buttons={addButton}
					onRetry={found.reload}
					search={found.search}
				/>
			</section>
			<section className="rn-panel admin-section" data-testid="admin-team-log">
				<div className="admin-section__heading">
					<div>
						<h2>Role changes</h2>
					</div>
				</div>
				{data.log.length === 0 ? (
					<Empty>No role has changed yet.</Empty>
				) : (
					<Rows>
						{data.log.map((entry) => (
							<RoleRow entry={entry} key={entry.id} />
						))}
					</Rows>
				)}
				<ListLimit max={STAFF_ACTIONS_MAX} shown={data.log.length} />
			</section>
			{change ? (
				<ModRoleSheet change={change} onClose={close} onDone={finish} />
			) : null}
			{reset ? (
				<ResetStepSheet member={reset} onClose={close} onDone={finish} />
			) : null}
		</>
	);
}
