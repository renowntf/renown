// A keepsake every year, and Team Fortress's own birthday on 24 August.

import {
	BIRTHDAY_EVERY_YEAR,
	BIRTHDAY_FIFTH_TITLE,
	BIRTHDAY_KEEPSAKES,
	BIRTHDAY_QUALITY_COLOURS,
	TF_BIRTHDAY,
	TF_BIRTHDAY_GIFTS,
	tfBirthdayParty,
} from "@renown/game-data";

import { GiftArt, GiftSlot } from "./birthday-view-art";
import { nth } from "./birthday-view-dates";
import { Rule } from "./shared";

// ---------- A keepsake every year ----------

export function Keepsakes({
	celebrated,
	state,
}: {
	celebrated: number;
	state: string;
}) {
	// The birthday this year's crate is for.
	const current = state === "opened" ? celebrated : celebrated + 1;
	return (
		<section aria-labelledby="bd-years-title" className="bd-years">
			<Rule>
				<span id="bd-years-title">A keepsake every year</span>
			</Rule>
			<ol className="bd-years__row">
				{BIRTHDAY_KEEPSAKES.map((gift, index) => {
					const year = index + 1;
					const got = year <= celebrated;
					const extra = year === 5 ? BIRTHDAY_FIFTH_TITLE : null;
					return (
						<li
							data-current={year === current}
							data-got={got}
							key={gift.id}
							title={gift.what}
						>
							<span className="bd-years__no">
								{year === current && !got ? "This year" : `Birthday ${year}`}
							</span>
							<span className="bd-slot__art">
								<GiftArt gift={gift} />
							</span>
							<b style={{ color: BIRTHDAY_QUALITY_COLOURS[gift.quality] }}>
								{gift.label}
							</b>
							<small>
								{gift.what}
								{extra ? ` Plus the title ${extra.label}.` : ""}
							</small>
							{got ? <span className="rn-stamp">Yours</span> : null}
						</li>
					);
				})}
			</ol>
			<p className="bd-years__every">
				And in every crate:{" "}
				{BIRTHDAY_EVERY_YEAR.map((gift) => gift.label).join(" and ")}.
			</p>
		</section>
	);
}

// ---------- Team Fortress's birthday ----------

export function TfBirthday({ now }: { now: Date }) {
	const party = tfBirthdayParty(now);
	const year = new Date(party.startsAt).getUTCFullYear();
	return (
		<section
			aria-labelledby="bd-tf-title"
			className="bd-tf"
			data-active={party.active}
		>
			<span aria-hidden="true" className="bd-bunting" />
			<div className="bd-tf__body">
				<p className="bd-tf__date">
					<b>{TF_BIRTHDAY.day}</b>
					<span>August</span>
				</p>
				<div>
					<p className="rn-eyebrow">
						{party.active ? "Today on every server" : `${year} on every server`}
					</p>
					<h3 id="bd-tf-title">
						{party.active
							? `Happy ${nth(party.age)} birthday, Team Fortress!`
							: `Team Fortress turns ${party.age}`}
					</h3>
					<p>
						A three-day party on every Renown server. Play one mission during it
						for:
					</p>
				</div>
				<ul className="bd-slots bd-slots--row">
					{TF_BIRTHDAY_GIFTS.map((gift) => (
						<GiftSlot gift={gift} key={gift.id} />
					))}
				</ul>
			</div>
		</section>
	);
}
