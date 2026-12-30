"use client";

// The small plate with a merc's Renown number under their profile card. A
// tap opens the ID card (its own chunk, fetched on the first open).

import { memberCardFinish, memberNumberText } from "@renown/game-data";
import dynamic from "next/dynamic";
import { useState } from "react";

import { useMemberCard } from "./use-member-card";

import "../../styles/id-card.css";

const IdCardDialog = dynamic(() =>
	import("./id-card-dialog").then((module) => module.IdCardDialog)
);

export function MemberCardChip({
	name,
	steamId,
}: {
	/** The name the page shows, so that card and profile agree. */
	name: string;
	steamId: string;
}) {
	const card = useMemberCard(steamId);
	const [open, setOpen] = useState(false);
	const [asked, setAsked] = useState(false);
	if (!card) {
		return null;
	}
	return (
		<>
			<button
				aria-haspopup="dialog"
				className="idc-chip"
				data-finish={memberCardFinish(card.number)}
				data-sound="expand"
				data-testid="id-card-chip"
				onClick={() => {
					setAsked(true);
					setOpen(true);
				}}
				title="Open the Renown ID card"
				type="button"
			>
				<small>Renown ID</small>
				<b>{memberNumberText(card.number)}</b>
			</button>
			{asked ? (
				<IdCardDialog
					card={{ ...card, name }}
					onOpenChange={setOpen}
					open={open}
				/>
			) : null}
		</>
	);
}
