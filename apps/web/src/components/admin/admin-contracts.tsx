"use client";

// /admin/season/contracts: the contracts, the season pass rewards and the
// live bonus event, each as JSON in a fold-out of its own, closed on open.
// Under an open editor one line says whether it reads. The text is an edit
// of the season like any other: the area's bar saves it, and a text that
// does not read, or an empty list, is never saved.

import type { RenownAdminConfig } from "@renown/game-data";

import { LoadFailed, LoadWait } from "./admin-wait";
import {
	EDITORS,
	editorProblem,
	editorText,
	entryCount,
} from "./season-changes";
import { useSeason } from "./season-store";

function Editor({
	config,
	editor: { key, label, rows },
}: Readonly<{
	config: RenownAdminConfig;
	editor: (typeof EDITORS)[number];
}>) {
	const { drafts, setDraft } = useSeason();
	const text = drafts[key] ?? editorText(config, key);
	const count = entryCount(text);
	const problem = editorProblem(key, text);
	return (
		<details className="rn-staff__editor motion-details">
			<summary>
				{label}
				{count === null ? null : <small> · {count}</small>}
			</summary>
			<div>
				{key === "featuredEvent" ? (
					<p className="admin-section__note">
						One event, or null while none runs.
					</p>
				) : null}
				<textarea
					aria-describedby={`editor-${key}`}
					aria-invalid={problem !== null}
					aria-label={label}
					onChange={(event) => setDraft(key, event.target.value)}
					rows={rows}
					spellCheck={false}
					value={text}
				/>
				<p
					className="rn-staff__reads"
					data-problem={problem !== null || undefined}
					id={`editor-${key}`}
				>
					{problem ?? "Reads fine."}
				</p>
			</div>
		</details>
	);
}

export function AdminContractsPage() {
	const { config, failed, retry } = useSeason();
	if (!config) {
		return failed ? <LoadFailed onRetry={retry} /> : <LoadWait />;
	}
	return (
		<section className="rn-panel admin-section" data-testid="admin-editors">
			<div className="admin-section__heading">
				<div>
					<h2>Contracts and rewards</h2>
				</div>
			</div>
			{EDITORS.map((editor) => (
				<Editor config={config} editor={editor} key={editor.key} />
			))}
		</section>
	);
}
