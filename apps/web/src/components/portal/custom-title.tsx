"use client";

// The box where a merc writes their own title (#282), in the Loadout's detail
// of the Custom Title. The card preview beside it shows the words as they are
// typed. The shape of the words is checked here as they come; the API has the
// last word on which ones it prints, and its refusal shows under the box.

import {
	CUSTOM_TITLE_MAX,
	CUSTOM_TITLE_MIN,
	cleanCustomTitle,
	customTitleProblem,
} from "@renown/game-data";

export interface OwnTitle {
	/** Why the last save was refused. */
	error: string | null;
	/** The words the API keeps, or null before the first ones. */
	kept: string | null;
	onSave: () => void;
	onType: (text: string) => void;
	typed: string;
}

export function CustomTitleForm({
	busy,
	title,
	worn,
}: {
	busy: boolean;
	title: OwnTitle;
	/** True while the title is on. */
	worn: boolean;
}) {
	const words = cleanCustomTitle(title.typed);
	const short = words.length < CUSTOM_TITLE_MIN;
	const wrong = short ? null : customTitleProblem(words);
	const problem = title.error ?? wrong;
	const saved = worn && words === title.kept;
	return (
		<form
			className="lk-title"
			onSubmit={(event) => {
				event.preventDefault();
				title.onSave();
			}}
		>
			<label htmlFor="lk-title-input">Your words</label>
			<div className="lk-title__row">
				<input
					aria-describedby="lk-title-help"
					aria-invalid={problem ? true : undefined}
					autoComplete="off"
					className="rn-input"
					data-testid="custom-title-input"
					enterKeyHint="done"
					id="lk-title-input"
					maxLength={CUSTOM_TITLE_MAX}
					onChange={(event) => title.onType(event.target.value)}
					spellCheck={false}
					value={title.typed}
				/>
				<button
					className="rn-btn rn-btn--sm rn-btn--go"
					data-testid="custom-title-save"
					disabled={busy || short || wrong !== null || saved}
					type="submit"
				>
					{saved ? "Saved" : "Save and wear"}
				</button>
			</div>
			<p
				className={problem ? "lk-title__error" : "lk-title__hint"}
				id="lk-title-help"
				role={problem ? "alert" : undefined}
			>
				{problem ??
					`${words.length} of ${CUSTOM_TITLE_MAX} letters. Everyone sees it, so no slurs and no staff names.`}
			</p>
		</form>
	);
}
