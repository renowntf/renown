"use client";

import Link from "next/link";
import { useEffect, useState } from "react";

import { SoloFrame } from "@/components/portal/solo-frame";
import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";
import SteamSignInButton from "@/components/steam-sign-in-button";

export default function LoginPage() {
	const [showSignIn, setShowSignIn] = useState(true);
	// "Enlist with an email" links here with #new: a recruit has no account
	// yet, so the form to make one comes first.
	useEffect(() => {
		if (window.location.hash === "#new") {
			setShowSignIn(false);
		}
	}, []);

	return (
		<SoloFrame>
			<section
				aria-labelledby="renown-auth-title"
				className="rn-paper rn-form rn-login"
			>
				<p className="rn-eyebrow">Enlistment form</p>
				<h1 id="renown-auth-title">{showSignIn ? "Sign in" : "Enlist"}</h1>

				<SteamSignInButton
					label={showSignIn ? "Sign in with Steam" : "Enlist with Steam"}
				/>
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
