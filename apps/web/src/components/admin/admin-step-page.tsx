"use client";

// The admin door for staff whose second step is missing: confirm it once per
// sign-in, or set it up first. The API refuses every admin route until then
// (apps/server second-step-guard.ts); this page only says so.

import Link from "next/link";

import { SoloFrame } from "../portal/solo-frame";
import { StepForm } from "../second-step/step-form";
import { SetUpStep } from "../second-step/step-notes";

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
				className="rn-paper rn-form rn-login"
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
					<SetUpStep />
				)}
				<Link className="rn-textlink" href="/">
					Back to Play
				</Link>
			</section>
		</SoloFrame>
	);
}
