"use client";

import { useState } from "react";

import { ActionError, ConfirmButton, SecuritySection } from "./security-parts";
import type { SessionsProps } from "./types";
import { useAction } from "./use-action";

/** Signs the account out everywhere but in this browser. It asks for no code:
 * a merc who lost the phone with the authenticator needs it most. */
export function SessionsSection({ onRevokeOthers }: SessionsProps) {
	const [isDone, setIsDone] = useState(false);
	const { error, pending, run } = useAction();
	return (
		<SecuritySection
			id="devices"
			lead="Lost a phone, or forgot to sign out on a shared PC? This signs your account out everywhere except in this browser."
			title="Other devices"
		>
			<ActionError message={error} />
			{isDone ? (
				<p className="rn-sec__note" role="status">
					Your account is signed out on all other devices.
				</p>
			) : null}
			<div className="rn-sec__actions">
				<ConfirmButton
					confirmLabel="Yes, sign them out"
					disabled={pending}
					onConfirm={async () => {
						setIsDone(false);
						const done = await run(async () => {
							await onRevokeOthers();
							return true;
						});
						setIsDone(done === true);
					}}
				>
					{pending ? "Signing out" : "Sign out on all other devices"}
				</ConfirmButton>
			</div>
		</SecuritySection>
	);
}
