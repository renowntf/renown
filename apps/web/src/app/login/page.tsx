"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";

import { SoloFrame } from "@/components/portal/solo-frame";
import { PasskeySignIn } from "@/components/second-step/passkey-sign-in";
import SignInForm from "@/components/sign-in-form";
import SignUpForm from "@/components/sign-up-form";
import SteamSignInButton from "@/components/steam-sign-in-button";
import { authClient } from "@/lib/auth-client";

export default function LoginPage() {
	const [showSignIn, setShowSignIn] = useState(true);
	const router = useRouter();
	// An account that arrives already signed in goes back to Play. Checked
	// once: signing in on this page has its own way on (the forms send it).
	const { data: session, isPending } = authClient.useSession();
	const checked = useRef(false);
	const [already, setAlready] = useState(false);
	useEffect(() => {
		if (isPending || checked.current) {
			return;
		}
		checked.current = true;
		if (session?.user) {
			setAlready(true);
			router.replace("/");
		}
	}, [isPending, router, session]);
	// "Enlist with an email" links here with #new: a recruit has no account
	// yet, so the form to make one comes first. This page only signs in and
	// makes accounts; enlisting itself is the recruiting office (/enlist),
	// where both forms send the account next.
	useEffect(() => {
		if (window.location.hash === "#new") {
			setShowSignIn(false);
		}
	}, []);

	if (already) {
		return (
			<SoloFrame>
				<section
					aria-labelledby="renown-auth-title"
					className="rn-paper rn-form rn-login"
				>
					<p className="rn-eyebrow">Renown account</p>
					<h1 id="renown-auth-title">Signed in</h1>
					<p>You are already signed in. Taking you back to Play.</p>
					<Link className="rn-btn rn-btn--go" href="/">
						Back to Play
					</Link>
				</section>
			</SoloFrame>
		);
	}

	return (
		<SoloFrame>
			<section
				aria-labelledby="renown-auth-title"
				className="rn-paper rn-form rn-login"
			>
				<p className="rn-eyebrow">Renown account</p>
				<h1 id="renown-auth-title">
					{showSignIn ? "Sign in" : "Create an account"}
				</h1>

				<SteamSignInButton
					label={showSignIn ? "Sign in with Steam" : "Sign up with Steam"}
				/>
				{showSignIn ? <PasskeySignIn /> : null}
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
