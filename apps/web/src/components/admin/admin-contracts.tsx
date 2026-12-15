"use client";

// /admin/season/contracts: the contracts, the season pass rewards and the
// live bonus event, each as JSON. A save parses every editor first; one
// that does not parse keeps the form as it is and says which.

import type { RenownAdminConfig } from "@renown/game-data";
import { useEffect, useState } from "react";

import { ConfigForm, useAdminConfig } from "./admin-config";

type EditorKey =
	| "contracts"
	| "featuredEvent"
	| "mapContracts"
	| "masteryContracts"
	| "seasonContracts"
	| "seasonPassRewards";

const EDITORS: readonly { key: EditorKey; label: string; rows: number }[] = [
	{ key: "contracts", label: "Mission contracts", rows: 12 },
	{ key: "mapContracts", label: "Map contract assignments", rows: 8 },
	{ key: "seasonContracts", label: "Season contracts", rows: 8 },
	{ key: "masteryContracts", label: "Mastery contracts", rows: 8 },
	{ key: "seasonPassRewards", label: "Season pass rewards", rows: 8 },
	{
		key: "featuredEvent",
		label: "Live bonus event (null for none)",
		rows: 5,
	},
];

type Texts = Record<EditorKey, string>;

function textsOf(config: RenownAdminConfig): Texts {
	const texts = {} as Texts;
	for (const { key } of EDITORS) {
		texts[key] = JSON.stringify(config[key], null, 2);
	}
	return texts;
}

export function AdminContractsPage() {
	const admin = useAdminConfig();
	const [texts, setTexts] = useState<Texts | null>(null);
	const { config } = admin;

	// The editors start from each answer of the API: the read, then each save.
	useEffect(() => {
		if (config) {
			setTexts(textsOf(config));
		}
	}, [config]);

	const build = (current: RenownAdminConfig): RenownAdminConfig | null => {
		if (!texts) {
			return null;
		}
		const next: Record<string, unknown> = { ...current };
		for (const editor of EDITORS) {
			try {
				next[editor.key] = JSON.parse(texts[editor.key]);
			} catch {
				admin.say(`${editor.label} is not valid JSON. Nothing was saved.`);
				return null;
			}
		}
		return next as unknown as RenownAdminConfig;
	};

	return (
		<ConfigForm admin={admin} onSubmit={build}>
			{texts ? (
				<div className="rn-panel admin-section admin-editors">
					{EDITORS.map((editor) => (
						<label key={editor.key}>
							<span>{editor.label}</span>
							<textarea
								onChange={(event) =>
									setTexts((current) =>
										current
											? { ...current, [editor.key]: event.target.value }
											: current
									)
								}
								rows={editor.rows}
								spellCheck={false}
								value={texts[editor.key]}
							/>
						</label>
					))}
				</div>
			) : null}
		</ConfigForm>
	);
}
