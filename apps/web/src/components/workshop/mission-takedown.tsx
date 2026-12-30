"use client";

// For staff on a shared mission's page: take it down with a reason the maker
// reads, or put it back. Nobody else sees it, and the API checks again.

import { CHAT_REASON_MAX, mayOpen, staffRoleOf } from "@renown/game-data";
import { type FormEvent, useState } from "react";
import { toast } from "sonner";

import { useSession } from "@/lib/use-session";

import { setTakedown } from "./workshop-api";

export function MissionTakedown({ down, id }: { down: boolean; id: string }) {
	const session = useSession();
	const [isDown, setDown] = useState(down);
	const [reason, setReason] = useState("");
	const [busy, setBusy] = useState(false);
	const user = session.data?.user as { role?: unknown } | undefined;
	if (!mayOpen(staffRoleOf(user?.role), "moderation")) {
		return null;
	}

	async function send(why: string | null) {
		setBusy(true);
		const problem = await setTakedown(id, why);
		setBusy(false);
		if (problem) {
			toast.error(problem);
			return;
		}
		setDown(why !== null);
		setReason("");
		toast.success(
			why === null
				? "The page is open again, while its maker shares it."
				: "The page is down."
		);
	}

	function takeDown(event: FormEvent) {
		event.preventDefault();
		if (reason.trim()) {
			send(reason.trim());
		}
	}

	return (
		<section aria-label="Staff" className="rn-paper ws-paper">
			<h2>Staff</h2>
			{isDown ? (
				<div className="ws-actions">
					<button
						className="rn-btn"
						disabled={busy}
						onClick={() => send(null)}
						type="button"
					>
						Put the page back
					</button>
				</div>
			) : (
				<form className="ws-takedown" onSubmit={takeDown}>
					<label className="ws-field">
						<span>Why? The maker reads it</span>
						<input
							autoComplete="off"
							className="rn-input"
							maxLength={CHAT_REASON_MAX}
							onChange={({ target }) => setReason(target.value)}
							required
							value={reason}
						/>
					</label>
					<button className="rn-btn" disabled={busy} type="submit">
						Take the page down
					</button>
				</form>
			)}
		</section>
	);
}
