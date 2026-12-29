"use client";

// Freelance tokens that wait for the signed-in merc to pick them
// (`GET /api/renown/token-claims`), and the pick itself (POST). A pick is
// safe to send again: the API gives one token a claim, the first one picked.

import { env } from "@renown/env/web";
import type { TradeTokens } from "@renown/game-data";
import { useCallback, useEffect, useState } from "react";

import { filledText, isRecord, parsedList } from "@/lib/api-read";
import { patientFetch } from "@/lib/patient-fetch";

const PATH = "/api/renown/token-claims";
const readClaims = patientFetch();

/** The ids of the claims that wait. Anything else in the answer is dropped. */
export function parseTokenClaims(value: unknown): string[] {
	return parsedList(isRecord(value) ? value.claims : null, (claim) =>
		isRecord(claim) ? filledText(claim.id) : null
	);
}

export interface PickedToken {
	/** The token the merc got. */
	token: string;
	/** All the tokens they hold now. */
	tokens: TradeTokens;
}

/** The answer to a pick, or null when it is not one. */
export function parsePickedToken(value: unknown): PickedToken | null {
	if (!(isRecord(value) && isRecord(value.tokens))) {
		return null;
	}
	const token = filledText(value.token);
	const tokens: Record<string, number> = {};
	for (const [key, count] of Object.entries(value.tokens)) {
		if (typeof count === "number" && count > 0) {
			tokens[key] = count;
		}
	}
	return token ? { token, tokens } : null;
}

/** What a pick came to: the token, no such claim any more, or no answer. */
export type TokenPick = PickedToken | "failed" | "gone";

async function sendPick(claimId: string, token: string): Promise<TokenPick> {
	try {
		const response = await fetch(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
			body: JSON.stringify({ claimId, token }),
			credentials: "include",
			headers: { "content-type": "application/json" },
			method: "POST",
		});
		if (response.status === 404) {
			return "gone";
		}
		const picked = response.ok ? parsePickedToken(await response.json()) : null;
		return picked ?? "failed";
	} catch {
		return "failed";
	}
}

export interface TokenClaimsState {
	/** A pick is on its way. */
	busy: boolean;
	/** The claim to show, or null. */
	claimId: string | null;
	pick: (claimId: string, token: string) => Promise<TokenPick>;
}

export function useTokenClaims(authenticated: boolean): TokenClaimsState {
	const [claims, setClaims] = useState<readonly string[]>([]);
	const [busy, setBusy] = useState(false);
	useEffect(() => {
		setClaims([]);
		if (!authenticated) {
			return;
		}
		const controller = new AbortController();
		readClaims(new URL(PATH, env.NEXT_PUBLIC_SERVER_URL), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then(async (response) => {
				if (response.ok) {
					setClaims(parseTokenClaims(await response.json()));
				}
			})
			// No answer: the claim keeps, and shows the next time Items opens.
			.catch((error: unknown) => error);
		return () => controller.abort();
	}, [authenticated]);
	const pick = useCallback(async (claimId: string, token: string) => {
		setBusy(true);
		const answer = await sendPick(claimId, token);
		if (answer !== "failed") {
			setClaims((waiting) => waiting.filter((id) => id !== claimId));
		}
		setBusy(false);
		return answer;
	}, []);
	return { busy, claimId: claims[0] ?? null, pick };
}
