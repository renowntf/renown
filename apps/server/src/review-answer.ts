import {
	APPLICATION_REASON_MAX,
	APPLICATION_REASON_MIN,
} from "@renown/game-data";
import { z } from "zod";

// Staff's answer in a review queue (applications, and any queue after it):
// accept or decline, and why. A decline always says why.

export const reviewAnswerSchema = z
	.object({
		accept: z.boolean(),
		reason: z.string().trim().max(APPLICATION_REASON_MAX).default(""),
	})
	.refine(
		(answer) => answer.accept || answer.reason.length >= APPLICATION_REASON_MIN
	);

export const REVIEW_ANSWER_HELP = `Say why, in ${APPLICATION_REASON_MIN} to ${APPLICATION_REASON_MAX} letters`;
