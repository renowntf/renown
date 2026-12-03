import { z } from "zod";

import { MAX_MESSAGE_LENGTH } from "./common";

export const feedbackInput = z.object({
	/** The paragraph or list item the reader selected, for block feedback. */
	block: z
		.object({
			id: z.string().min(1).max(200),
			text: z.string().min(1).max(4000),
		})
		.optional(),
	message: z.string().trim().min(1).max(MAX_MESSAGE_LENGTH),
	/** Page-level feedback carries a thumbs up or down. */
	opinion: z.enum(["good", "bad"]).optional(),
	url: z.url(),
});

export type FeedbackInput = z.infer<typeof feedbackInput>;
