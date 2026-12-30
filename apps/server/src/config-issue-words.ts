import type { z } from "zod";

type Issue = z.core.$ZodIssue;

const isNumber = (origin: string) => origin === "number" || origin === "int";

function tooSmall(issue: Extract<Issue, { code: "too_small" }>): string {
	return isNumber(issue.origin)
		? `Use ${issue.minimum} or more.`
		: "It is empty or too short.";
}

function tooBig(issue: Extract<Issue, { code: "too_big" }>): string {
	if (isNumber(issue.origin)) {
		return `Use ${issue.maximum} or less.`;
	}
	return issue.origin === "string"
		? `Use ${issue.maximum} characters or less.`
		: `It takes ${issue.maximum} at most.`;
}

/** What a refused field needs, for the staff member who typed it: never the
 * checker's own words ("Too small: expected number to be >=1"). Empty when
 * the name of the field is all there is to say. */
export function whatFieldNeeds(issue: Issue): string {
	switch (issue.code) {
		case "too_small":
			return tooSmall(issue);
		case "too_big":
			return tooBig(issue);
		case "invalid_type":
			if (issue.expected === "int") {
				return "Use a whole number.";
			}
			return issue.expected === "number" ? "Use a number." : "";
		default:
			return "";
	}
}
