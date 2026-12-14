"use client";

// Wrapping a slice of cake for a friend: pick a paper, see the parcel with
// their name on the tag, and send it. A centred dialog on a wide screen and
// a bottom drawer on a phone (@renown/ui Credenza): the papers scroll inside
// it and the two keys stay put under them. Styles: styles/birthday/wrap.css.

import type { BirthdayFriend, CakeWrap } from "@renown/game-data";
import {
	CAKE_GIVER_XP,
	CAKE_SLICE_XP,
	CAKE_WRAP_PAPERS,
	CAKE_WRAPS,
} from "@renown/game-data";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaTitle,
} from "@renown/ui/components/credenza";

import { Parcel } from "./birthday-view-parcel";

export function WrapSheet({
	busy,
	friend,
	from,
	onOpenChange,
	onPick,
	onSend,
	open,
	wrap,
}: {
	busy: boolean;
	/** The friend the slice is for. Kept while the sheet closes. */
	friend: BirthdayFriend | null;
	/** The sender's own name, for the tag. */
	from: string;
	onOpenChange: (open: boolean) => void;
	onPick: (wrap: CakeWrap) => void;
	onSend: () => void;
	open: boolean;
	wrap: CakeWrap;
}) {
	return (
		<Credenza onOpenChange={onOpenChange} open={open && friend !== null}>
			<CredenzaContent
				className="bd-wrap"
				footer={
					<div className="bd-wrap__keys">
						<CredenzaClose className="rn-btn rn-btn--sm">Not now</CredenzaClose>
						<button
							className="rn-btn rn-btn--go"
							data-sound="none"
							disabled={busy}
							onClick={onSend}
							type="button"
						>
							Wrap and send
							<small>+{CAKE_GIVER_XP} XP</small>
						</button>
					</div>
				}
			>
				<div className="bd-wrap__head">
					<CredenzaTitle className="bd-wrap__title">
						Wrap a slice for {friend?.name}
					</CredenzaTitle>
					<CredenzaDescription className="bd-wrap__lede">
						Pick a paper. They get +{CAKE_SLICE_XP} XP and a parcel to unwrap on
						their Gifts page.
					</CredenzaDescription>
				</div>
				<div className="bd-wrap__stage" data-wrap={wrap}>
					<Parcel key={wrap} wrap={wrap} />
					<div className="bd-wrap__tag">
						<i aria-hidden="true" />
						<span>To: {friend?.name}</span>
						<span>From: {from}</span>
						<b>{CAKE_WRAP_PAPERS[wrap].label}</b>
					</div>
				</div>
				<div aria-label="Paper" className="bd-papers" role="radiogroup">
					{CAKE_WRAPS.map((paper) => (
						// biome-ignore lint/a11y/useSemanticElements: a picture tile, not a native radio
						<button
							aria-checked={paper === wrap}
							className="bd-paper"
							data-sound="item-pick"
							key={paper}
							onClick={() => onPick(paper)}
							role="radio"
							title={CAKE_WRAP_PAPERS[paper].what}
							type="button"
						>
							<Parcel wrap={paper} />
							<span>{CAKE_WRAP_PAPERS[paper].label}</span>
						</button>
					))}
				</div>
			</CredenzaContent>
		</Credenza>
	);
}
