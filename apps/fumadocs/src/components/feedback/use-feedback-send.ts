"use client";

import { type ChangeEvent, useCallback, useState, useTransition } from "react";

import { submitDocsFeedback } from "./action";
import { type FeedbackResult, feedbackErrorText } from "./common";
import type { FeedbackInput } from "./schema";

/** What a form adds to the message: the block it is about, or the opinion. */
type FeedbackAbout = Omit<FeedbackInput, "message" | "url">;

/**
 * The message box and the send of both feedback forms (page-feedback.tsx,
 * block-feedback.tsx): the text, the error shown under it and the send in
 * flight. `send` does nothing while the message is empty or a send runs.
 */
export function useFeedbackSend() {
	const [message, setMessage] = useState("");
	const [error, setError] = useState<string | null>(null);
	const [isPending, startTransition] = useTransition();

	const onMessageChange = useCallback(
		(event: ChangeEvent<HTMLTextAreaElement>) => {
			setMessage(event.target.value);
		},
		[]
	);

	const send = useCallback(
		(about: FeedbackAbout, onSent: () => void) => {
			const text = message.trim();
			if (!text || isPending) {
				return;
			}
			startTransition(async () => {
				const result = await submitDocsFeedback({
					...about,
					message: text,
					url: window.location.href,
				}).catch((): FeedbackResult => ({ ok: false, reason: "failed" }));
				if (result.ok) {
					setError(null);
					onSent();
				} else {
					setError(feedbackErrorText(result));
				}
			});
		},
		[isPending, message]
	);

	return {
		error,
		isPending,
		message,
		onMessageChange,
		send,
		setError,
		setMessage,
	};
}
