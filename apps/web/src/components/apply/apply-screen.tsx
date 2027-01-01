"use client";

// renown.tf/apply: one paper with a key for each role. Under the open role
// stand its needs, checked by the API against the merc's own numbers, then
// the form or the reason there is none, then what they sent before.

import {
	APPLICATION_ROLE_INFO,
	APPLICATION_ROLES,
	type ApplicationRole,
	type ApplicationsAnswer,
} from "@renown/game-data";
import type { Route } from "next";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";

import { LinkSteamPanel } from "@/components/link-steam-panel";
import Loader from "@/components/loader";
import {
	SessionCheckPage,
	sessionCheckFailed,
} from "@/components/shell/session-check";
import SteamSignInButton from "@/components/steam-sign-in-button";
import { keepReturnPath } from "@/lib/return-path";
import { useSession } from "@/lib/use-session";

import { type ApplyAnswer, readApplications } from "./apply-api";
import { ApplyForm } from "./apply-form";
import { NeedsList, OwnApplications, StateNote } from "./apply-parts";

import "../../styles/apply.css";

function RoleKeys({ role }: Readonly<{ role: ApplicationRole }>) {
	return (
		<nav aria-label="Roles" className="ap-roles">
			{APPLICATION_ROLES.map((each) => (
				<Link
					aria-current={each === role ? "page" : undefined}
					data-testid={`apply-role-${each}`}
					href={`/apply?role=${each}` as Route}
					key={each}
					replace
					scroll={false}
				>
					{APPLICATION_ROLE_INFO[each].label}
				</Link>
			))}
		</nav>
	);
}

function RolePart({
	answer,
	onSent,
	role,
	userId,
}: Readonly<{
	answer: ApplicationsAnswer;
	onSent: (answer: ApplicationsAnswer) => void;
	role: ApplicationRole;
	userId: string;
}>) {
	const view = answer.roles.find((each) => each.role === role);
	if (!view) {
		return null;
	}
	return (
		<>
			<NeedsList checks={view.checks} />
			<StateNote state={view.state} />
			{view.state.kind === "ready" ? (
				<ApplyForm
					key={`${userId}:${role}`}
					onSent={onSent}
					role={role}
					userId={userId}
				/>
			) : null}
			<OwnApplications applications={answer.applications} />
		</>
	);
}

export function ApplyScreen({ role }: Readonly<{ role: ApplicationRole }>) {
	const sessionCheck = useSession();
	const { data: session, isPending, refetch } = sessionCheck;
	const userId = session?.user.id ?? null;
	const [read, setRead] = useState<ApplyAnswer | null>(null);
	const [turn, setTurn] = useState(0);

	// biome-ignore lint/correctness/useExhaustiveDependencies: turn reads again
	useEffect(() => {
		if (!userId) {
			return;
		}
		const controller = new AbortController();
		readApplications(controller.signal).then((answer) => {
			if (!controller.signal.aborted) {
				setRead(answer);
			}
		});
		return () => controller.abort();
	}, [turn, userId]);

	let body: ReactNode;
	if (isPending || (userId && !read)) {
		body = <Loader />;
	} else if (sessionCheckFailed(sessionCheck)) {
		// No answer is not a guest: the merc may well be signed in.
		body = <SessionCheckPage label="Apply" onRetry={() => refetch()} />;
	} else if (!userId) {
		body = (
			// Either way to sign in comes back here (lib/return-path.ts).
			// biome-ignore lint/a11y/noStaticElementInteractions: it only notes the page
			<div className="ap-guest" onClickCapture={keepReturnPath}>
				<p>Sign in to see what this role needs and how far you are.</p>
				<SteamSignInButton label="Sign in with Steam" />
				<Link className="rn-textlink" href="/login">
					Other ways to sign in
				</Link>
			</div>
		);
	} else if (read?.kind === "steam") {
		body = <LinkSteamPanel feature="apply" />;
	} else if (read?.kind === "ready") {
		body = (
			<RolePart
				answer={read.answer}
				onSent={(answer) => setRead({ answer, kind: "ready" })}
				role={role}
				userId={userId}
			/>
		);
	} else {
		body = (
			<>
				<p className="rn-field__error" role="alert">
					{read?.error}
				</p>
				<button
					className="rn-btn"
					onClick={() => {
						setRead(null);
						setTurn(turn + 1);
					}}
					type="button"
				>
					Try again
				</button>
			</>
		);
	}

	return (
		<section
			aria-labelledby="renown-apply-title"
			className="rn-paper rn-form rn-form--wide ap"
		>
			<p className="rn-eyebrow">Help run Renown</p>
			<h1 id="renown-apply-title">Apply</h1>
			<RoleKeys role={role} />
			<p className="ap-line">{APPLICATION_ROLE_INFO[role].line}</p>
			{body}
		</section>
	);
}
