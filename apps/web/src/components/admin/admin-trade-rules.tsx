"use client";

// What trades and how much of it in a day. An admin changes the rules; a mod
// reads them. With all three kinds off nobody trades, and a trade can still
// be taken back.

import {
	COSMETIC_CATALOG,
	isTradableCosmetic,
	TRADE_RULE_LIMITS,
	type TradeRules,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { adminWrite } from "./admin-api";

import "../../styles/admin/limits.css";

const KINDS = [
	["bars", "Australium bars"],
	["items", "Mann Co. items"],
	["heads", "Robot heads"],
] as const;
const NUMBERS = [
	["dailyBars", "Bars a merc can give in a day"],
	["dailyTrades", "Trades a merc can make in a day"],
	["missions", "Missions to clear before trading"],
] as const;

const TRADABLE = COSMETIC_CATALOG.filter(isTradableCosmetic);

type Numbers = Record<(typeof NUMBERS)[number][0], string>;

/** The items that do not trade, one by one. */
function BlockedItems({
	blocked,
	onBlocked,
}: Readonly<{
	blocked: readonly string[];
	onBlocked: (blocked: readonly string[]) => void;
}>) {
	return (
		<div>
			<label>
				Items that do not trade
				<select
					className="rn-input"
					disabled={blocked.length >= TRADE_RULE_LIMITS.blockedItems}
					onChange={(event) => onBlocked([...blocked, event.target.value])}
					value=""
				>
					<option disabled value="">
						Add an item
					</option>
					{TRADABLE.filter((item) => !blocked.includes(item.id)).map((item) => (
						<option key={item.id} value={item.id}>
							{item.name}
						</option>
					))}
				</select>
			</label>
			{TRADABLE.filter((item) => blocked.includes(item.id)).map((item) => (
				<p className="rn-staff__note" key={item.id}>
					{item.name}{" "}
					<button
						aria-label={`Let ${item.name} trade again`}
						className="rn-btn rn-btn--sm"
						onClick={() => onBlocked(blocked.filter((id) => id !== item.id))}
						type="button"
					>
						Remove
					</button>
				</p>
			))}
		</div>
	);
}

export function TradeRulesForm({
	mayChange,
	onSaved,
	path,
	rules,
}: Readonly<{
	mayChange: boolean;
	onSaved: () => void;
	path: string;
	rules: TradeRules;
}>) {
	const [kinds, setKinds] = useState({
		bars: rules.bars,
		heads: rules.heads,
		items: rules.items,
	});
	const [numbers, setNumbers] = useState<Numbers>({
		dailyBars: String(rules.dailyBars),
		dailyTrades: String(rules.dailyTrades),
		missions: String(rules.missions),
	});
	const [blockedItems, setBlockedItems] = useState(rules.blockedItems);
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);
	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const next: TradeRules = {
			...kinds,
			blockedItems,
			dailyBars: Number(numbers.dailyBars),
			dailyTrades: Number(numbers.dailyTrades),
			missions: Number(numbers.missions),
		};
		const fits = NUMBERS.every(
			([key]) =>
				numbers[key].trim() !== "" &&
				Number.isInteger(next[key]) &&
				next[key] >= 0 &&
				next[key] <= TRADE_RULE_LIMITS[key]
		);
		if (!fits) {
			setMessage("Every field needs a whole number in its range.");
			return;
		}
		setSaving(true);
		const error = await adminWrite(path, next);
		setSaving(false);
		setMessage(error ?? "Saved.");
		if (!error) {
			onSaved();
		}
	};
	return (
		<section
			aria-labelledby="trade-rules"
			className="rn-panel admin-section"
			data-testid="trade-rules"
		>
			<div className="admin-section__heading">
				<h2 id="trade-rules">Rules</h2>
			</div>
			<form noValidate onSubmit={submit}>
				<fieldset className="admin-limits" disabled={!mayChange || saving}>
					<legend className="sr-only">Trade rules</legend>
					{KINDS.map(([key, label]) => (
						<label className="admin-choice" key={key}>
							<input
								checked={kinds[key]}
								onChange={(event) =>
									setKinds({ ...kinds, [key]: event.target.checked })
								}
								type="checkbox"
							/>
							<span>
								<strong>{label} trade</strong>
							</span>
						</label>
					))}
					<div className="admin-number-grid">
						{NUMBERS.map(([key, label]) => (
							<label key={key}>
								{label}
								<input
									max={TRADE_RULE_LIMITS[key]}
									min={0}
									onChange={(event) =>
										setNumbers({ ...numbers, [key]: event.target.value })
									}
									step={1}
									type="number"
									value={numbers[key]}
								/>
							</label>
						))}
					</div>
					<BlockedItems blocked={blockedItems} onBlocked={setBlockedItems} />
				</fieldset>
				{message ? (
					<p aria-live="polite" className="rn-staff__message" role="status">
						{message}
					</p>
				) : null}
				{mayChange ? (
					<button
						className="rn-btn rn-btn--blu"
						disabled={saving}
						type="submit"
					>
						Save rules
					</button>
				) : (
					<p className="admin-section__note">Only an admin changes these.</p>
				)}
			</form>
		</section>
	);
}
