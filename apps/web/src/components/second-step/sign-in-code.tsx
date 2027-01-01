"use client";

// The second step of an email sign-in: the code from the app, or a recovery
// code. The API holds the half-done sign-in in a cookie for a few minutes.

import { sendSignInCode } from "@/lib/change-answer";
import { authCall, isSignedIn } from "@/lib/second-step-api";

import { CodeForm } from "./code-form";

export function SignInCode({
	onBack,
	onDone,
}: Readonly<{ onBack: () => void; onDone: () => void }>) {
	return (
		<div className="rn-step" data-testid="sign-in-code">
			<p>One more step: this account asks for a code.</p>
			<CodeForm
				autoFocus
				canRecover
				onSend={async (kind, code) => {
					await sendSignInCode(
						() =>
							authCall(
								kind === "app"
									? "/two-factor/verify-totp"
									: "/two-factor/verify-backup-code",
								{ body: { code }, method: "POST" }
							),
						isSignedIn
					);
					onDone();
				}}
				submitLabel="Sign in"
			>
				<button className="rn-btn" onClick={onBack} type="button">
					Back
				</button>
			</CodeForm>
		</div>
	);
}
