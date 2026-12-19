"use client";

// The one save bar of the Season area, at the foot of the page column: away
// while nothing changed, then how many changes wait, and for a moment that
// they are saved. A save the API refused says why and keeps the changes.

import { changesLine } from "./season-changes";
import { useSeason } from "./season-store";

export function SeasonSaveBar() {
	const { count, discard, notice, save, saving } = useSeason();
	const shown = count > 0 || notice !== null;
	return (
		<div className="rn-staff__foot" data-testid="season-save">
			<p aria-live="polite" className="sr-only" role="status">
				{notice?.text ?? (count > 0 ? changesLine(count) : "")}
			</p>
			{shown ? (
				<div className="rn-staff__save">
					<p aria-hidden="true">{notice?.text ?? changesLine(count)}</p>
					{count > 0 ? (
						<div className="rn-staff__save-buttons">
							<button
								className="rn-btn rn-btn--sm"
								disabled={saving}
								onClick={discard}
								type="button"
							>
								Discard
							</button>
							<button
								className="rn-btn rn-btn--go"
								disabled={saving}
								onClick={save}
								type="button"
							>
								{saving ? "Saving" : "Save changes"}
							</button>
						</div>
					) : null}
				</div>
			) : null}
		</div>
	);
}
