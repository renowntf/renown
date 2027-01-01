"use client";

// A new password for an account with an email (/login/reset). Without a token
// it asks for the address and mails a link; that link comes back here with
// `?token=` for the new password, or with `?error=` when it is too old or was
// used. While Renown sends no mail it says so.

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import { type FirstCodeMemory, sendNewPassword } from "@/lib/change-answer";
import {
	saveNewPassword,
	sendResetLink,
	useMailSending,
} from "@/lib/mail-client";

import Loader from "./loader";
import { SoloFrame } from "./portal/solo-frame";
import { ActionError, TextField } from "./security/security-parts";
import { useAction } from "./security/use-action";
import SteamSignInButton from "./steam-sign-in-button";

const SHORTEST = 8;
const LONGEST = 128;

type Step =
	| { kind: "ask"; isLinkOld: boolean }
	| { kind: "choose"; token: string }
	| { kind: "loading" };

export function ResetPassword() {
	const [step, setStep] = useState<Step>({ kind: "loading" });

	// Read once, then left out of the address: the token is as good as a
	// password until it is used.
	useEffect(() => {
		const params = new URLSearchParams(window.location.search);
		const token = params.get("token");
		const isLinkOld = params.has("error");
		if (token || isLinkOld) {
			window.history.replaceState(null, "", "/login/reset");
		}
		setStep((current) => {
			if (current.kind !== "loading") {
				return current;
			}
			return token ? { kind: "choose", token } : { isLinkOld, kind: "ask" };
		});
	}, []);

	return (
		<SoloFrame>
			<section
				aria-labelledby="renown-reset-title"
				className="rn-paper rn-form rn-login"
			>
				<p className="rn-eyebrow">Renown account</p>
				<h1 id="renown-reset-title">New password</h1>
				{step.kind === "loading" ? <Loader /> : null}
				{step.kind === "ask" ? <AskForLink isLinkOld={step.isLinkOld} /> : null}
				{step.kind === "choose" ? (
					<ChoosePassword
						onNewLink={() => setStep({ isLinkOld: false, kind: "ask" })}
						token={step.token}
					/>
				) : null}
				<Link className="rn-textlink" href="/login">
					Back to sign in
				</Link>
			</section>
		</SoloFrame>
	);
}

function AskForLink({ isLinkOld }: { isLinkOld: boolean }) {
	const sending = useMailSending();
	const [email, setEmail] = useState("");
	const [sentTo, setSentTo] = useState<string | null>(null);
	const { error, pending, run } = useAction();

	if (sending === "loading") {
		return <Loader />;
	}
	if (sending === "no") {
		return (
			<>
				<p>
					Renown cannot send mail right now, so a password cannot be reset here.
					If your account has Steam, sign in with Steam.
				</p>
				<SteamSignInButton label="Sign in with Steam" />
			</>
		);
	}
	if (sentTo) {
		return (
			<p role="status">
				If {sentTo} has a Renown account, a link is on its way there. It works
				for one hour.
			</p>
		);
	}
	return (
		<>
			{isLinkOld ? (
				<p className="rn-account__note" data-good="false" role="status">
					That link is too old or was used already. Ask for a new one.
				</p>
			) : null}
			<p>Enter the email of your account, and a link comes to it.</p>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					const address = email.trim();
					run(async () => {
						await sendResetLink(address);
						setSentTo(address);
					});
				}}
			>
				<TextField
					autoComplete="email"
					inputMode="email"
					label="Email"
					name="email"
					onChange={setEmail}
					type="email"
					value={email}
				/>
				<ActionError message={error} />
				<button
					className="rn-btn"
					disabled={pending || email.trim().length === 0}
					type="submit"
				>
					{pending ? "Sending" : "Send me a link"}
				</button>
			</form>
		</>
	);
}

function ChoosePassword({
	onNewLink,
	token,
}: {
	onNewLink: () => void;
	token: string;
}) {
	const router = useRouter();
	const [password, setPassword] = useState("");
	const memory = useRef<FirstCodeMemory>({ isLost: false });
	const { error, pending, run } = useAction();
	return (
		<>
			<p>
				At least {SHORTEST} characters. Every device that is signed in to this
				account is signed out.
			</p>
			<form
				onSubmit={(event) => {
					event.preventDefault();
					run(async () => {
						await sendNewPassword(
							() => saveNewPassword(token, password),
							memory.current
						);
						toast.success("Password changed. Sign in with it.");
						router.push("/login");
					});
				}}
			>
				<TextField
					autoComplete="new-password"
					label="New password"
					maxLength={LONGEST}
					name="new-password"
					onChange={setPassword}
					type="password"
					value={password}
				/>
				<ActionError message={error} />
				<button
					className="rn-btn"
					disabled={pending || password.length < SHORTEST}
					type="submit"
				>
					{pending ? "Saving" : "Save the new password"}
				</button>
			</form>
			{error ? (
				<button className="rn-textlink" onClick={onNewLink} type="button">
					Ask for a new link
				</button>
			) : null}
		</>
	);
}
