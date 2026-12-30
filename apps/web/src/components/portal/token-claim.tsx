"use client";

// A Freelance token that waits for its merc: a note over the backpack, and
// the sheet to pick one in. A centred dialog on a wide screen and a bottom
// drawer on a phone (@renown/ui Credenza): the tokens scroll inside it and
// the two keys stay put under them. It is gone once a token is picked.
// Styles: styles/token-claim.css.

import type { TradeTokens } from "@renown/game-data";
import { FREELANCE_TOKEN_KEYS } from "@renown/game-data";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaTitle,
} from "@renown/ui/components/credenza";
import Image from "next/image";
import { useState } from "react";
import { toast } from "sonner";

import { playSound } from "../sound";
import { useTokenClaims } from "../use-token-claims";
import { tokenName } from "./items-backpack";
import { tokenArt } from "./shared";

import "../../styles/token-claim.css";

export function TokenClaim({
	authenticated,
	onClaimed,
}: {
	authenticated: boolean;
	/** All the tokens the merc holds, with the new one. */
	onClaimed: (tokens: TradeTokens) => void;
}) {
	const { busy, claimId, pick } = useTokenClaims(authenticated);
	const [open, setOpen] = useState(false);
	const [token, setToken] = useState<string | null>(null);

	async function claim() {
		if (!(claimId && token) || busy) {
			return;
		}
		const answer = await pick(claimId, token);
		if (answer === "failed") {
			playSound("error");
			toast.error("Could not claim it. Try again in a minute.");
			return;
		}
		setOpen(false);
		setToken(null);
		if (answer === "gone") {
			playSound("error");
			toast.error("There is no token to claim any more.");
			return;
		}
		playSound("item-token");
		toast.success(`${tokenName(answer.token)} claimed.`);
		onClaimed(answer.tokens);
	}

	return (
		<>
			{claimId ? (
				<p className="bp-note tk-note">
					<span>
						Some of your tokens got lost before 18 December. Pick one Freelance
						token to make up for it.
					</span>
					<button
						className="rn-btn rn-btn--sm"
						onClick={() => setOpen(true)}
						type="button"
					>
						Pick a token
					</button>
				</p>
			) : null}
			<Credenza onOpenChange={setOpen} open={open && claimId !== null}>
				<CredenzaContent
					className="tk-claim"
					footer={
						<div className="tk-claim__keys">
							<CredenzaClose className="rn-btn rn-btn--sm">
								Not now
							</CredenzaClose>
							<button
								className="rn-btn rn-btn--go"
								data-sound="none"
								disabled={busy || !token}
								onClick={claim}
								type="button"
							>
								Claim token
							</button>
						</div>
					}
				>
					<div className="tk-claim__head">
						<CredenzaTitle className="tk-claim__title">
							Pick your token
						</CredenzaTitle>
						<CredenzaDescription className="tk-claim__lede">
							One Freelance token for a class or a weapon slot. You can pick
							once.
						</CredenzaDescription>
					</div>
					<div
						aria-label="Freelance tokens"
						className="tk-claim__tokens"
						role="radiogroup"
					>
						{FREELANCE_TOKEN_KEYS.map((key) => (
							// biome-ignore lint/a11y/useSemanticElements: a picture tile, not a native radio
							<button
								aria-checked={key === token}
								className="tk-token"
								data-sound="item-pick"
								disabled={busy}
								key={key}
								onClick={() => setToken(key)}
								role="radio"
								type="button"
							>
								<Image
									alt=""
									height={56}
									src={tokenArt(key)}
									unoptimized
									width={56}
								/>
								<span>{tokenName(key)}</span>
							</button>
						))}
					</div>
				</CredenzaContent>
			</Credenza>
		</>
	);
}
