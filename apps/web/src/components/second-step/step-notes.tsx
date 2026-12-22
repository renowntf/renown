"use client";

// What stands in place of the confirm form when there is nothing to confirm
// with yet: a link to set it up, or a fresh sign-in.

import Link from "next/link";

import { authClient } from "@/lib/auth-client";
import { dropPush } from "@/lib/push/push-client";
import { keepReturnPath } from "@/lib/return-path";

import { useAction } from "../security/use-action";

import "../../styles/views/second-step.css";

export function SetUpStep({ onGo }: Readonly<{ onGo?: () => void }>) {
	return (
		<div className="rn-step" data-testid="step-set-up">
			<p>
				Staff accounts need two-step sign-in: a passkey, or an authenticator app
				on your phone. It takes a minute.
			</p>
			<div className="rn-step__buttons">
				<Link
					className="rn-btn rn-btn--go"
					href="/account/security"
					onClick={onGo}
				>
					Set it up
				</Link>
			</div>
		</div>
	);
}

export function SignInAgain() {
	const { error, pending, run } = useAction();
	return (
		<div className="rn-step" data-testid="step-sign-in-again">
			<p>
				To set this up, sign in again first: your last sign-in is more than an
				hour old. You come back to this page right after.
			</p>
			{error ? (
				<p className="rn-field__error" role="alert">
					{error}
				</p>
			) : null}
			<div className="rn-step__buttons">
				<button
					className="rn-btn rn-btn--go"
					disabled={pending}
					onClick={() =>
						run(async () => {
							await dropPush();
							const answer = await authClient.signOut();
							if (answer.error) {
								throw new Error(answer.error.message);
							}
							keepReturnPath();
							window.location.assign("/login");
						})
					}
					type="button"
				>
					Sign in again
				</button>
			</div>
		</div>
	);
}
