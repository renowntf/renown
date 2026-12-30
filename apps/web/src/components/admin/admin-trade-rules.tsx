"use client";

// What trades and how much of it in a day. An admin changes the rules; a mod
// reads them. With all three kinds off nobody trades, and a trade can still
// be taken back.

import {
	COSMETIC_CATALOG,
	isTradableCosmetic,
	parseTradeRules,
	TRADE_CHANGES_MAX,
	TRADE_RULE_LIMITS,
	type TradeRuleNumber,
	type TradeRules,
	type TradeRulesChange,
} from "@renown/game-data";
import { type FormEvent, useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";

import { adminWrite, shortWhen } from "./admin-api";
import { Facts, Row, Rows } from "./admin-rows";
import { ListLimit } from "./list-limit";
import { saveFrom } from "./save-from";
import {
	rulesChangeWords,
	TRADE_KIND_WORDS,
	TRADE_NUMBER_WORDS,
} from "./trade-rule-words";

import "../../styles/admin/limits.css";

const TRADABLE = COSMETIC_CATALOG.filter(isTradableCosmetic);

type Numbers = Record<TradeRuleNumber, string>;

/** One value for each rule that is a number. */
function eachNumber<T>(
	valueOf: (key: TradeRuleNumber) => T
): Record<TradeRuleNumber, T> {
	return Object.fromEntries(
		TRADE_NUMBER_WORDS.map(([key]) => [key, valueOf(key)])
	) as Record<TradeRuleNumber, T>;
}

const kindsOf = ({ bars, heads, items }: TradeRules) => ({
	bars,
	heads,
	items,
});
const numbersOf = (rules: TradeRules): Numbers =>
	eachNumber((key) => String(rules[key]));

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
	read,
	rules,
}: Readonly<{
	mayChange: boolean;
	onSaved: () => void;
	path: string;
	/** The rules set now, or null when they could not be read. */
	read: () => Promise<TradeRules | null>;
	rules: TradeRules;
}>) {
	const [from, setFrom] = useState(rules);
	const [kinds, setKinds] = useState(() => kindsOf(rules));
	const [numbers, setNumbers] = useState(() => numbersOf(rules));
	const [blockedItems, setBlockedItems] = useState(rules.blockedItems);
	const [message, setMessage] = useState("");
	const [saving, setSaving] = useState(false);
	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const next: TradeRules = {
			...kinds,
			...eachNumber((key) => Number(numbers[key])),
			blockedItems,
		};
		const fits = TRADE_NUMBER_WORDS.every(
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
		const saved = await saveFrom({
			from,
			read,
			save: () => adminWrite(path, { ...next, from }),
			to: parseTradeRules(next),
		});
		setSaving(false);
		setMessage(saved.error ?? "Saved.");
		if (saved.from !== from) {
			setFrom(saved.from);
			setKinds(kindsOf(saved.from));
			setNumbers(numbersOf(saved.from));
			setBlockedItems(saved.from.blockedItems);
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
					{TRADE_KIND_WORDS.map(([key, label]) => (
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
						{TRADE_NUMBER_WORDS.map(([key, label]) => (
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

/** The last changes of the rules: what moved, who did it and when. */
export function TradeRulesChanges({
	changes,
}: Readonly<{ changes: readonly TradeRulesChange[] }>) {
	const zone = useTimeZone();
	if (changes.length === 0) {
		return null;
	}
	return (
		<section
			aria-labelledby="trade-rules-changes"
			className="rn-panel admin-section"
		>
			<div className="admin-section__heading">
				<h2 id="trade-rules-changes">Changes of the rules</h2>
			</div>
			<Rows testId="trade-rules-changes">
				{changes.map((change) => (
					<Row key={change.rev}>
						{rulesChangeWords(change).map((line) => (
							<p className="rn-staff__said" key={line}>
								{line}
							</p>
						))}
						<Facts facts={[change.by, shortWhen(change.at, zone)]} />
					</Row>
				))}
			</Rows>
			<ListLimit max={TRADE_CHANGES_MAX} shown={changes.length} />
		</section>
	);
}
