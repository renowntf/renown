"use client";

// Power Up Canteens by kind (game-data canteens.ts): on the run report for
// the team, each merc, each wave and the bots, and on a merc's stats over
// every run that counted kinds. A run from before the kinds shows its totals
// alone; with no canteens, nothing shows.

import type {
	CanteenCounts,
	CanteenKind,
	CanteenTally,
	CanteenUse,
	MatchSquadMerc,
	RunSession,
} from "@renown/game-data";
import {
	CANTEEN_LABELS,
	canteenCount,
	canteensByCount,
	canteenTally,
	mostUsedCanteen,
	teamCanteens,
} from "@renown/game-data";
import Image from "next/image";

import "../../styles/mvm-stats.css";
import "../../styles/canteens.css";

function CanteenIcon({ kind }: { kind: CanteenKind }) {
	return (
		<Image
			alt=""
			className="cn-icon"
			height={32}
			src={`/assets/tf2/canteens/${kind}.webp`}
			unoptimized
			width={32}
		/>
	);
}

/** "2 canteens" for a run without kinds, "2 more, kind unknown" beside some. */
function unknownText(count: number, known: number): string {
	if (known > 0) {
		return `${count} more, kind unknown`;
	}
	return count === 1 ? "1 canteen" : `${count} canteens`;
}

/** "Used: 4 Crits, 2 ÜberCharge", each with its icon. */
function CanteenLine({
	counts,
	total,
	word,
}: {
	counts: CanteenCounts;
	/** Every canteen, those of an unknown kind too. */
	total?: number;
	word: string;
}) {
	const known = canteenCount(counts);
	const unknown = Math.max(0, (total ?? known) - known);
	if (known + unknown === 0) {
		return null;
	}
	return (
		<div className="cn-line">
			<span className="cn-word">{word}</span>
			<ul>
				{canteensByCount(counts).map(({ count, kind }) => (
					<li key={kind}>
						<CanteenIcon kind={kind} />
						{`${count} ${CANTEEN_LABELS[kind]}`}
					</li>
				))}
				{unknown > 0 ? <li>{unknownText(unknown, known)}</li> : null}
			</ul>
		</div>
	);
}

function CanteenBlock({ name, tally }: { name: string; tally: CanteenTally }) {
	return (
		<section aria-label={`${name}, canteens`} className="cn-block">
			<h4>{name}</h4>
			<CanteenLine
				counts={tally.kinds?.used ?? {}}
				total={tally.used}
				word="Used"
			/>
			<CanteenLine
				counts={tally.kinds?.shared ?? {}}
				total={tally.shared}
				word="Shared"
			/>
		</section>
	);
}

interface CanteenMerc {
	id: string;
	name: string;
	tally: CanteenTally;
}

interface WaveUse {
	id: string;
	name: string;
	use: CanteenUse;
}

/** Each wave with a canteen, and who used what in it. */
function wavesOf(mercs: readonly CanteenMerc[]) {
	const waves = new Map<number, WaveUse[]>();
	for (const { id, name, tally } of mercs) {
		for (const { wave, ...use } of tally.kinds?.waves ?? []) {
			waves.set(wave, [...(waves.get(wave) ?? []), { id, name, use }]);
		}
	}
	return [...waves].toSorted(([one], [other]) => one - other);
}

/** The run report's canteens: the team, each merc, each wave, the bots. */
export function CanteenPanel({
	bots,
	run,
	squad = [],
}: {
	/** The bots' canteens of the run, apart from everybody's. */
	bots?: CanteenUse;
	/** The reader's own run, for an API that sends no canteens per merc. */
	run: Pick<RunSession, "canteens" | "scoreboard">;
	squad?: readonly MatchSquadMerc[];
}) {
	const own = canteenTally(run.scoreboard, run.canteens);
	const listed = squad.flatMap(({ canteens, displayName, playerId }) =>
		canteens ? [{ id: playerId, name: displayName, tally: canteens }] : []
	);
	const mercs: CanteenMerc[] =
		listed.length === 0 && own
			? [{ id: "you", name: "You", tally: own }]
			: listed;
	const team =
		mercs.length > 1
			? teamCanteens(mercs.map(({ tally }) => tally))
			: undefined;
	const waves = wavesOf(mercs);
	if (mercs.length === 0 && !bots) {
		return null;
	}
	return (
		<section
			aria-label="Canteens, this run"
			className="mv-run"
			data-testid="run-canteens"
		>
			<h3 className="mv-run__title">Canteens, this run</h3>
			<div className="cn-blocks">
				{team ? <CanteenBlock name="Team" tally={team} /> : null}
				{mercs.map(({ id, name, tally }) => (
					<CanteenBlock key={id} name={name} tally={tally} />
				))}
				{bots ? (
					<CanteenBlock
						name="Bots"
						tally={{
							kinds: { ...bots, waves: [] },
							shared: canteenCount(bots.shared),
							used: canteenCount(bots.used),
						}}
					/>
				) : null}
			</div>
			{waves.length > 0 ? (
				<ol aria-label="Canteens per wave" className="cn-waves">
					{waves.map(([wave, uses]) => (
						<li key={wave}>
							<h4>{`Wave ${wave}`}</h4>
							{uses.map(({ id, name, use }) => (
								<div className="cn-wave" key={id}>
									{mercs.length > 1 ? <b>{name}</b> : null}
									<CanteenLine counts={use.used} word="Used" />
									<CanteenLine counts={use.shared} word="Shared" />
								</div>
							))}
						</li>
					))}
				</ol>
			) : null}
		</section>
	);
}

/** A merc's canteens by kind over their career, and the kind used most. */
export function CareerCanteens({ canteens }: { canteens?: CanteenUse }) {
	if (!canteens) {
		return null;
	}
	const most = mostUsedCanteen(canteens.used);
	return (
		<section
			aria-label="Canteens by kind"
			className="mv-group cn--dark"
			data-testid="career-canteens"
		>
			<h3 className="mv-group__title">Canteens by kind</h3>
			{most ? (
				<p className="cn-most">
					<CanteenIcon kind={most} />
					{`Most used: ${CANTEEN_LABELS[most]}`}
				</p>
			) : null}
			<CanteenLine counts={canteens.used} word="Used" />
			<CanteenLine counts={canteens.shared} word="Shared" />
			<p className="cn-note">
				Career, over the runs that counted kinds. Older runs are in the totals
				only.
			</p>
		</section>
	);
}
