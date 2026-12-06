"use client";

import { cn } from "cnfast";
import { buttonVariants } from "fumadocs-ui/components/ui/button";
import { type LucideIcon, ThumbsDown, ThumbsUp } from "lucide-react";
import { usePathname } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useState } from "react";

import { MAX_MESSAGE_LENGTH } from "./common";
import { useFeedbackSend } from "./use-feedback-send";

type Opinion = "good" | "bad";

const OPINIONS: readonly [Opinion, string, LucideIcon][] = [
	["good", "Yes", ThumbsUp],
	["bad", "Not really", ThumbsDown],
];

/** One of the two answers to "Was this page helpful?". */
function OpinionButton({
	icon: Icon,
	label,
	onChoose,
	pressed,
	value,
}: {
	icon: LucideIcon;
	label: string;
	onChoose: (value: Opinion) => void;
	pressed: boolean;
	value: Opinion;
}) {
	const choose = useCallback(() => onChoose(value), [onChoose, value]);
	return (
		<button
			aria-pressed={pressed}
			className={cn(
				buttonVariants({
					color: pressed ? "primary" : "secondary",
					size: "sm",
				}),
				"gap-1.5"
			)}
			onClick={choose}
			type="button"
		>
			<Icon aria-hidden="true" className="size-3.5" />
			{label}
		</button>
	);
}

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
	const {
		error,
		isPending,
		message,
		onMessageChange,
		send,
		setError,
		setMessage,
	} = useFeedbackSend();

	useEffect(() => {
		setSent(readSent(storageKey));
		setOpinion(null);
		setMessage("");
		setError(null);
	}, [setError, setMessage, storageKey]);

	const choose = useCallback(
		(value: Opinion) => {
			setOpinion(value);
			setError(null);
		},
		[setError]
	);

	const cancel = useCallback(() => setOpinion(null), []);

	const submit = useCallback(
		(event: FormEvent<HTMLFormElement>) => {
			event.preventDefault();
			if (!opinion) {
				return;
			}
			send({ opinion }, () => {
				writeSent(storageKey);
				setSent(true);
			});
		},
		[opinion, send, storageKey]
	);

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
					{OPINIONS.map(([value, label, icon]) => (
						<OpinionButton
							icon={icon}
							key={value}
							label={label}
							onChoose={choose}
							pressed={opinion === value}
							value={value}
						/>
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
						onChange={onMessageChange}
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
							onClick={cancel}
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
