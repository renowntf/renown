"use client";

// The admin door for staff whose second step is missing: confirm it once per
// sign-in, or set it up right here. It stands at the address of the page they
// opened, which shows as soon as that is done. The API refuses every admin
// route until then (apps/server second-step-guard.ts); this page only says so.

import Link from "next/link";

import { SoloFrame } from "../portal/solo-frame";
import { StepForm } from "../second-step/step-form";
import { WiredSecurity } from "../security/wired-security";

const nothing = () => undefined;

export function AdminStepPage({
	onPassed = nothing,
	step,
}: Readonly<{ onPassed?: () => void; step: "needed" | "setup" }>) {
	const isSetUp = step === "needed";
	return (
		<SoloFrame testId="admin-step">
			<section
				aria-labelledby="admin-step-title"
				className={
					isSetUp
						? "rn-paper rn-form rn-login"
						: "rn-paper rn-form rn-form--wide rn-security"
				}
			>
				<p className="rn-eyebrow">Admin</p>
				<h1 id="admin-step-title">
					{isSetUp ? "Confirm it's you" : "Set up two-step sign-in"}
				</h1>
				{isSetUp ? (
					<>
						<p>The admin pages ask once each time you sign in.</p>
						<StepForm action={null} onPassed={onPassed} />
					</>
				) : (
					<>
						<p>
							Staff need an authenticator app or a passkey for the admin pages.
							Pick one below. It takes a minute, and then the page you wanted
							opens. The rest of Renown works without it.
						</p>
						<WiredSecurity onSetUp={onPassed} />
					</>
				)}
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}
