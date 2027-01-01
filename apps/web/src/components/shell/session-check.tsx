// The masthead's sign-in check when it fails. The session check (better-auth
// GET /api/auth/get-session, through patientFetch in lib/auth-client.ts)
// gets 8 s a try and three tries; when the last one fails there is no
// session and no guest answer either, so in place of "Checking Steam" the
// masthead says so and offers Try again.

/** What the masthead needs of better-auth's session atom. */
export interface SessionCheckState {
	data: unknown;
	error: unknown;
	isPending: boolean;
}

/** True when the check ended without an answer: no session, an error, and
 *  not a plain "signed out" (401). */
export function sessionCheckFailed(state: SessionCheckState): boolean {
	if (state.isPending || state.data || !state.error) {
		return false;
	}
	const status = (state.error as { status?: unknown }).status;
	return status !== 401;
}

/** A page's body when the check failed: the same words and Try again, in place
 *  of the signed-out view (which would be wrong for a signed-in merc). The
 *  masthead keeps the alert, so this one is a plain status. */
export function SessionCheckPage({
	label,
	onRetry,
}: {
	label: string;
	onRetry: () => void;
}) {
	return (
		<section
			aria-label={label}
			className="rn-session-fail"
			data-auth-state="error"
		>
			<p>Could not reach Renown to check your sign-in.</p>
			<button className="rn-btn" onClick={onRetry} type="button">
				Try again
			</button>
		</section>
	);
}

export function SessionCheckFailed({ onRetry }: { onRetry: () => void }) {
	return (
		<div className="rn-mast__fail" data-auth-state="error" role="alert">
			<span>Could not reach Renown to check your sign-in.</span>
			<button className="rn-btn rn-btn--sm" onClick={onRetry} type="button">
				Try again
			</button>
		</div>
	);
}
