"use client";

// Daily duty on Play: one line while today is not punched yet, with what the
// day pays. It leads to the punch card on Contracts (daily-duty.tsx). It is a
// file of its own so the lobby does not wait for the card and its styles.

import type {
	DailyDuty,
	DutyRewardKind,
	TunableValues,
} from "@renown/game-data";

import { useDailyDuty } from "../use-daily-duty";
import { useDutyTunables } from "../use-duty-tunables";
import { Pay } from "./contract-rotation-parts";
import { dutyDayPay } from "./daily-duty-lines";
import { ITEM_ART, MVM_CASH_IMAGE_URL } from "./shared";

import "../../styles/punch-card/notice.css";

/** The item icon of each star's pay. Late Slips and Rerolls have no game
 *  icon, so they are drawn as the paper they are. */
export const DUTY_PAY_ART: Partial<Record<DutyRewardKind, string>> = {
	banner: `${ITEM_ART}/banner.webp`,
	boost: MVM_CASH_IMAGE_URL,
	title: `${ITEM_ART}/title.webp`,
};

/** On Play: a reminder while today is not punched yet. */
export function DailyDutyNotice({
	authenticated,
	onOpen,
}: {
	authenticated: boolean;
	onOpen: () => void;
}) {
	const { duty } = useDailyDuty(authenticated);
	const values = useDutyTunables();
	if (!duty || duty.today) {
		return null;
	}
	return <DutyNoticeButton duty={duty} onOpen={onOpen} values={values} />;
}

/** What the day pays: the XP, the bars, and the star's item if it has one. */
function DutyNoticePay({
	day,
	values,
}: {
	day: number;
	values: TunableValues;
}) {
	const { bars, extra, xp } = dutyDayPay(day, values);
	const art = extra ? DUTY_PAY_ART[extra.kind] : undefined;
	return (
		<span className="dd-notice__pay">
			<Pay reward={{ bars, xp }} />
			{extra ? (
				<span className="dd-notice__extra">
					{art ? (
						// biome-ignore lint/performance/noImgElement: small local icon
						<img alt="" height={20} src={art} width={20} />
					) : null}
					{extra.name}
				</span>
			) : null}
		</span>
	);
}

/** The reminder's button: the day to punch and all it pays. */
export function DutyNoticeButton({
	duty,
	onOpen,
	values,
}: {
	duty: DailyDuty;
	onOpen: () => void;
	values: TunableValues;
}) {
	return (
		<button
			className="dd-notice"
			data-sound="item-paper"
			onClick={() => {
				onOpen();
				// Before Contracts scrolls, so it lands on the card.
				window.history.replaceState(null, "", "/contracts#daily-duty");
				requestAnimationFrame(() =>
					document
						.getElementById("daily-duty")
						?.scrollIntoView({ behavior: "smooth", block: "start" })
				);
			}}
			type="button"
		>
			<span aria-hidden="true" className="dd-notice__card">
				<i />
				<i />
				<i />
			</span>
			<span>
				<b>
					{duty.streak > 0
						? `Day ${duty.streak + 1} of your streak`
						: "Report for duty"}
				</b>
				<DutyNoticePay day={duty.streak + 1} values={values} />
			</span>
			<span className="dd-notice__go">Punch in</span>
		</button>
	);
}
