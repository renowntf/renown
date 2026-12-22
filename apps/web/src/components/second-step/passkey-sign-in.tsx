"use client";

// "Sign in with a passkey" on the sign-in page. A browser that cannot use
// passkeys gets no button.

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { toast } from "sonner";

import { authClient } from "@/lib/auth-client";
import { canUsePasskeys, signInWithPasskey } from "@/lib/second-step-api";

import { useAction } from "../security/use-action";

export function PasskeySignIn() {
	const router = useRouter();
	const { refetch } = authClient.useSession();
	const { error, pending, run } = useAction();
	// Known in the browser only, so the first drawing has no button.
	const [isSupported, setSupported] = useState(false);
	useEffect(() => setSupported(canUsePasskeys()), []);
	if (!isSupported) {
		return null;
	}
	return (
		<>
			<button
				className="rn-btn"
				data-testid="passkey-sign-in"
				disabled={pending}
				onClick={() =>
					run(async () => {
						await signInWithPasskey();
						refetch();
						router.push("/enlist");
						toast.success("Signed in");
					})
				}
				type="button"
			>
				{pending ? "Waiting for your device" : "Sign in with a passkey"}
			</button>
			{error ? (
				<p className="rn-field__error" role="alert">
					{error}
				</p>
			) : null}
		</>
	);
}
