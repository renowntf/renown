"use client";

import { cn } from "cnfast";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { usePathname } from "next/navigation";
import { type FormEvent, useEffect, useState, useTransition } from "react";

import { submitDocsFeedback } from "./action";
import {
	type FeedbackResult,
	feedbackErrorText,
	MAX_MESSAGE_LENGTH,
} from "./common";

type Opinion = "good" | "bad";

function readSent(key: string) {
	try {
		return window.localStorage.getItem(key) === "1";
	} catch {
		return false;
	}
}

function writeSent(key: string) {
	try {
		window.localStorage.setItem(key, "1");
	} catch {
		// Storage can be blocked; the feedback was still sent.
	}
}

/** "Was this page helpful?" at the end of a docs page. */
export function PageFeedback() {
	const pathname = usePathname();
	const storageKey = `renown-docs-feedback:${pathname}`;
	const [sent, setSent] = useState(false);
	const [opinion, setOpinion] = useState<Opinion | null>(null);
	const [message, setMessage] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	useEffect(() => {
		setSent(readSent(storageKey));
		setOpinion(null);
		setMessage("");
		setError(null);
	}, [storageKey]);

	function submit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		if (!(opinion && message.trim()) || isPending) {
			return;
		}
		startTransition(async () => {
			const result = await submitDocsFeedback({
				message: message.trim(),
				opinion,
				url: window.location.href,
			}).catch((): FeedbackResult => ({ ok: false, reason: "failed" }));
			if (result.ok) {
				writeSent(storageKey);
				setSent(true);
				setError(null);
			} else {
				setError(feedbackErrorText(result));
			}
		});
	}

	if (sent) {
		return (
			<section className="mt-10 rounded-xl border bg-fd-card p-4 text-fd-muted-foreground text-sm">
				Thanks for the feedback. It helps us fix the docs.
			</section>
		);
	}

	return (
		<section
			aria-labelledby="page-feedback-title"
			className="mt-10 rounded-xl border bg-fd-card p-4"
		>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="font-medium text-sm" id="page-feedback-title">
					Was this page helpful?
				</h2>
				<div className="flex gap-2">
					{(
						[
							["good", "Yes", ThumbsUp],
							["bad", "Not really", ThumbsDown],
						] as const
					).map(([value, label, Icon]) => (
						<button
							aria-pressed={opinion === value}
							className={cn(
								buttonVariants({
									color: opinion === value ? "primary" : "secondary",
									size: "sm",
								}),
								"gap-1.5"
							)}
							key={value}
							onClick={() => {
								setOpinion(value);
								setError(null);
							}}
							type="button"
						>
							<Icon aria-hidden="true" className="size-3.5" />
							{label}
						</button>
					))}
				</div>
			</div>
			{opinion ? (
				<form className="mt-4 flex flex-col gap-3" onSubmit={submit}>
					<label className="text-sm" htmlFor="page-feedback-message">
						{opinion === "good"
							? "What helped? Anything still missing?"
							: "What was wrong or hard to follow?"}
					</label>
					<textarea
						className="w-full resize-y rounded-lg border bg-fd-background p-3 text-sm placeholder:text-fd-muted-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-fd-ring"
						id="page-feedback-message"
						maxLength={MAX_MESSAGE_LENGTH}
						onChange={(event) => setMessage(event.target.value)}
						required
						rows={3}
						value={message}
					/>
					{error ? (
						<p className="text-red-500 text-sm" role="alert">
							{error}
						</p>
					) : null}
					<div className="flex justify-end gap-2">
						<button
							className={buttonVariants({ color: "ghost", size: "sm" })}
							onClick={() => setOpinion(null)}
							type="button"
						>
							Cancel
						</button>
						<button
							className={buttonVariants({ color: "primary", size: "sm" })}
							disabled={isPending || !message.trim()}
							type="submit"
						>
							{isPending ? "Sending..." : "Send feedback"}
						</button>
					</div>
				</form>
			) : null}
		</section>
	);
}
