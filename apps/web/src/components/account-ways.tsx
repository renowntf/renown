// The account page's list of ways to sign in: the email and Steam.

import type { SignInMethods } from "@/lib/account-sign-in";

export function AccountWays({
	email,
	onRetry,
	ways,
}: Readonly<{
	/** The account's address, or null when it has none of its own. */
	email: string | null;
	onRetry: () => void;
	/** Null when they could not be read. */
	ways: SignInMethods | null;
}>) {
	if (!ways) {
		return (
			<>
				<h2>Sign-in</h2>
				<p role="alert">Could not read how your account signs in.</p>
				<button className="rn-btn" onClick={onRetry} type="button">
					Try again
				</button>
			</>
		);
	}
	return (
		<>
			<h2>Sign-in</h2>
			<ul className="rn-account__methods">
				<li className="rn-account__method" data-testid="account-email">
					<span>Email</span>
					<strong data-missing={!(ways.email && email)}>
						{ways.email && email ? email : "Not added"}
					</strong>
				</li>
				<li className="rn-account__method" data-testid="account-steam">
					<span>Steam</span>
					<strong data-missing={!ways.steamId}>
						{ways.steamId ? "Connected" : "Not connected"}
					</strong>
				</li>
			</ul>
		</>
	);
}
