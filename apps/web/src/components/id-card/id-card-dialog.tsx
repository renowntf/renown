"use client";

// The ID card up close, over a blurred page (the bottom drawer on a phone),
// with a ready post for X and the profile's link to copy.

import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaTitle,
} from "@renown/ui/components/credenza";
import type { MemberCard } from "@renown/game-data";
import {
	memberNumberText,
	memberPlaceText,
	memberSinceText,
} from "@renown/game-data";
import { toast } from "sonner";

import { SITE_URL } from "@/lib/site";

import { playSound } from "../sound";
import { IdCard } from "./id-card";

import "../../styles/id-card.css";

/** The profile the card belongs to, whose link preview is the card. */
export function idCardLink(card: MemberCard): string {
	return `${SITE_URL}/records/player/${encodeURIComponent(card.steamId)}`;
}

/** A ready post on X with the profile's link. */
export function idCardPost(card: MemberCard): string {
	const query = new URLSearchParams({
		text: `${card.name} is player ${memberNumberText(card.number)} on Renown`,
		url: idCardLink(card),
	});
	return `https://x.com/intent/post?${query}`;
}

async function copyLink(card: MemberCard) {
	try {
		await navigator.clipboard.writeText(idCardLink(card));
		playSound("item-paper");
		toast.success("Link copied. Paste it in Discord or Steam chat.");
	} catch {
		toast.error("Could not copy. Copy the address bar instead.");
	}
}

export function IdCardDialog({
	card,
	onOpenChange,
	open,
}: {
	card: MemberCard;
	onOpenChange: (open: boolean) => void;
	open: boolean;
}) {
	return (
		<Credenza onOpenChange={onOpenChange} open={open}>
			<CredenzaContent
				className="idc-dialog"
				footer={
					<div className="idc-dialog__foot">
						<a
							className="rn-btn rn-btn--go"
							href={idCardPost(card)}
							rel="noopener noreferrer"
							target="_blank"
						>
							Share on X
						</a>
						<button
							className="rn-btn"
							onClick={() => void copyLink(card)}
							type="button"
						>
							Copy link
						</button>
						<CredenzaClose className="rn-btn idc-dialog__close">
							Close
						</CredenzaClose>
					</div>
				}
			>
				<div className="idc-dialog__stage">
					<IdCard card={card} />
				</div>
				<div className="idc-dialog__words">
					<CredenzaTitle className="idc-dialog__title">
						Renown player
					</CredenzaTitle>
					<CredenzaDescription className="idc-dialog__line">
						<span>{memberPlaceText(card)}</span>
						<span>First sign-in {memberSinceText(card)}</span>
					</CredenzaDescription>
				</div>
			</CredenzaContent>
		</Credenza>
	);
}
