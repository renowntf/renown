"use client";

// Making a merc a mod and taking it back: the question, the API call and
// what it answered. The Team page and the Players page ask the same way. The
// API checks the admin role again and refuses what may not be done.

import { useState } from "react";

import { adminWrite } from "./admin-api";
import { Refused } from "./admin-wait";
import { StaffQuestion } from "./staff-sheet";

export interface ModChange {
	name: string;
	/** "mod" grants the role, null takes it back. */
	role: "mod" | null;
	userId: string;
}

export function ModRoleSheet({
	change,
	onClose,
	onDone,
}: Readonly<{
	change: ModChange;
	onClose: () => void;
	onDone: (done: string) => void;
}>) {
	const { name, role, userId } = change;
	const [busy, setBusy] = useState(false);
	const [refusal, setRefusal] = useState<string | null>(null);
	const act = async () => {
		setBusy(true);
		setRefusal(null);
		const error = await adminWrite(
			`/api/renown/admin/team/${encodeURIComponent(userId)}/role`,
			{ role }
		);
		setBusy(false);
		if (error) {
			setRefusal(error);
			return;
		}
		onDone(role ? `${name} is a mod now.` : `${name} is no longer a mod.`);
	};
	return (
		<StaffQuestion
			act={role ? "Make mod" : "Take back mod"}
			busy={busy}
			look={role ? "blu" : "red"}
			onAct={act}
			onClose={onClose}
			title={role ? `Make ${name} a mod?` : `Take back mod from ${name}?`}
		>
			<p>
				{role
					? "A mod can read reports, mute and ban in chat, look up players and trace reports. A mod cannot change the season, the servers or the team."
					: "They lose the admin pages at once."}
			</p>
			{refusal ? <Refused text={refusal} /> : null}
		</StaffQuestion>
	);
}
