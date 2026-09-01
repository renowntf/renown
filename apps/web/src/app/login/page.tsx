"use client";

import Link from "next/link";
import { useState } from "react";

import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";

export default function LoginPage() {
	const [showSignIn, setShowSignIn] = useState(true);

	return (
		<main className="renown-auth-page">
			<section aria-labelledby="renown-auth-title" className="renown-auth-card">
				<Link className="renown-auth-card__brand" href="/">
					RENOWN<span>.TF</span>
				</Link>
				<div className="renown-auth-card__eyebrow">STEAM ACCOUNT ACCESS</div>
				<h1 id="renown-auth-title">Enter the operation</h1>
				<p className="renown-auth-card__intro">
					Sign in with Steam to save your XP, contracts, loadout, and match
					records.
				</p>
				{showSignIn ? (
					<SignInForm onSwitchToSignUp={() => setShowSignIn(false)} />
				) : (
					<SignUpForm onSwitchToSignIn={() => setShowSignIn(true)} />
				)}
				<Link className="renown-auth-card__back" href="/">
					MAIN MENU
				</Link>
			</section>
		</main>
	);
}
