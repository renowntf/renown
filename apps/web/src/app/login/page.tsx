"use client";

import Link from "next/link";
import { useState } from "react";

import { SoloFrame } from "@/components/portal/solo-frame";
import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";
import SteamSignInButton from "@/components/steam-sign-in-button";

export default function LoginPage() {
	const [showSignIn, setShowSignIn] = useState(true);

	return (
		<SoloFrame>
			<section
				aria-labelledby="renown-auth-title"
				className="rn-paper rn-form rn-login"
			>
				<p className="rn-eyebrow">Enlistment form</p>
				<h1 id="renown-auth-title">Sign in</h1>
				<p>
					Your Steam account keeps your XP, contracts, loadout and run reports.
					There is nothing to install.
				</p>
				<SteamSignInButton label="Sign in with Steam" />
				<div className="rn-or">or use an email</div>
				{showSignIn ? (
					<SignInForm onSwitchToSignUp={() => setShowSignIn(false)} />
				) : (
					<SignUpForm onSwitchToSignIn={() => setShowSignIn(true)} />
				)}
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}
