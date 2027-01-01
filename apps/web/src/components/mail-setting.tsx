"use client";

// The monthly report by email (/account), beside the browser notifications.
// Off until the merc turns it on, which needs an address they confirmed and
// a Steam account. Without the server's mail settings there is nothing here.

import type { MailAnswer } from "@renown/game-data";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";

import {
	readMail,
	saveMonthlyReport,
	sendConfirmLink,
} from "@/lib/mail-client";
import { switchSaver } from "@/lib/switch-save";
import { whenBackOnTab } from "@/lib/when-shown-again";

import { ActionError } from "./security/security-parts";
import { useAction } from "./security/use-action";

const FAILED = "That did not work. Please try again.";

type Loaded = "failed" | "off" | MailAnswer;

export function MailSetting({ email }: { email: string | null }) {
	const [loaded, setLoaded] = useState<Loaded | null>(null);
	const [saving, setSaving] = useState(false);
	const [saveSwitch] = useState(() =>
		switchSaver<"monthly">((now) => setSaving(now.size > 0))
	);
	const section = useRef<HTMLElement>(null);

	const load = useCallback(async () => {
		setLoaded((await readMail()) ?? "failed");
	}, []);

	useEffect(() => {
		void load();
	}, [load]);

	// The confirm link opens in another tab: back here the switch is ready.
	const waits = typeof loaded === "object" && loaded?.address === "unconfirmed";
	useEffect(
		() =>
			waits
				? whenBackOnTab(async () => {
						const answer = await readMail();
						if (answer) {
							setLoaded(answer);
						}
					})
				: undefined,
		[waits]
	);

	// Every report links to /account#mail, and this comes after the page.
	const isShown = loaded !== null && loaded !== "off";
	useEffect(() => {
		if (isShown && window.location.hash === "#mail") {
			section.current?.scrollIntoView();
		}
	}, [isShown]);

	if (loaded === null || loaded === "off") {
		return null;
	}

	async function flip(next: boolean) {
		const show = (monthly: boolean) =>
			setLoaded((current) =>
				current !== null && typeof current === "object"
					? { ...current, monthly }
					: current
			);
		const saved = await saveSwitch("monthly", {
			next,
			read: async () => {
				const answer = await readMail();
				return answer && answer !== "off" ? answer.monthly : null;
			},
			save: saveMonthlyReport,
			show,
		});
		if (!saved) {
			toast.error(FAILED);
		}
	}

	return (
		<section
			aria-labelledby="mail-title"
			className="rn-push"
			data-testid="mail-setting"
			id="mail"
			ref={section}
		>
			<h2 id="mail-title">Monthly report by email</h2>
			<MailBody
				email={email}
				loaded={loaded}
				onFlip={flip}
				onRetry={load}
				saving={saving}
			/>
		</section>
	);
}

export function MailBody({
	email,
	loaded,
	onFlip,
	onRetry,
	saving,
}: {
	email: string | null;
	loaded: "failed" | MailAnswer;
	onFlip: (next: boolean) => void;
	onRetry: () => void;
	/** The switch is being saved: it takes no press, and keeps the focus. */
	saving: boolean;
}) {
	if (loaded === "failed") {
		return (
			<>
				<p>Your email setting did not load.</p>
				<button className="rn-btn" onClick={onRetry} type="button">
					Try again
				</button>
			</>
		);
	}
	const isReady = loaded.address === "confirmed" && loaded.steam;
	return (
		<>
			{/* One that is on can always be turned off. */}
			{isReady || loaded.monthly ? (
				<ul className="rn-account__methods">
					<li>
						<label className="rn-push__switch">
							<span className="rn-push__words">
								<strong>Monthly report</strong>
								<span>Your missions, waves, robots and best run</span>
							</span>
							<input
								aria-busy={saving || undefined}
								aria-checked={loaded.monthly}
								aria-disabled={saving || undefined}
								checked={loaded.monthly}
								onChange={(event) => onFlip(event.currentTarget.checked)}
								role="switch"
								type="checkbox"
							/>
							<span aria-hidden className="rn-push__track" />
						</label>
					</li>
				</ul>
			) : (
				<p>
					Get your month in Mann vs. Machine by email: missions, waves, robots
					and your best run.
				</p>
			)}
			{isReady ? (
				<p className="rn-account__hint">
					One email at the start of each month. Every one has a link that turns
					it off.
				</p>
			) : (
				<MailNeed answer={loaded} email={email} />
			)}
		</>
	);
}

/** What is still missing before a report can go out. */
function MailNeed({
	answer,
	email,
}: {
	answer: MailAnswer;
	email: string | null;
}) {
	const { error, pending, run } = useAction();
	const [sentTo, setSentTo] = useState<string | null>(null);

	if (answer.address === "none" || !email) {
		return <p>Add an email to this account first, above.</p>;
	}
	if (answer.address === "confirmed") {
		return <p>Connect Steam first, above: the report is about your runs.</p>;
	}
	if (sentTo) {
		return (
			<p role="status">
				Check {sentTo} for a link. Once you press it, you can turn the report on
				here.
			</p>
		);
	}
	return (
		<>
			<p>Confirm your email first.</p>
			<button
				className="rn-btn"
				disabled={pending}
				onClick={() =>
					run(async () => {
						await sendConfirmLink(email);
						setSentTo(email);
					})
				}
				type="button"
			>
				{pending ? "Sending" : "Send me a confirm link"}
			</button>
			<ActionError message={error} />
		</>
	);
}
