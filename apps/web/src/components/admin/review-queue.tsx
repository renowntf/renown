"use client";

// A staff queue: what mercs sent, the ones that wait first come first, and
// the newest answers. Each that waits is accepted or declined with a reason.
// The kind of thing in it (an application, a Workshop item) brings its own
// words between the name and the reason. Which part is on show is in the
// address (?show=answered). The API checks again who may answer, and answers
// once.

import {
	APPLICATION_REASON_MAX,
	APPLICATION_REASON_MIN,
	type ApplicationStatus,
	REVIEW_SHOWS,
	type ReviewShow,
} from "@renown/game-data";
import type { Route } from "next";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { type FormEvent, type ReactNode, useCallback, useState } from "react";

import { TfDropdown } from "@/components/portal/tf-dropdown";
import { useTimeZone } from "@/lib/time-zone/store";

import { ShowMore } from "../support/support-parts";
import { adminWrite, shortWhen } from "./admin-api";
import { useDesk } from "./admin-desk";
import { Empty, Facts, Row, Rows, StaffFace } from "./admin-rows";
import { LoadFailed, LoadWait } from "./admin-wait";
import type { StaffPage } from "./staff-pages";
import { StaffSheet } from "./staff-sheet";
import { useStaffPages } from "./use-staff-pages";

/** What every kind of item in a queue has. */
export interface ReviewItem {
	answeredAt: string | null;
	answeredBy: string | null;
	id: string;
	image: string | null;
	mayAnswer: boolean;
	name: string;
	reason: string;
	sentAt: string;
	status: ApplicationStatus;
	steamId: string;
}

export interface ReviewPage<T extends ReviewItem> extends StaffPage {
	items: T[];
	waiting: number;
}

/** The rows of one page. */
const PAGE = 50;

interface Asking<T> {
	accept: boolean;
	item: T;
}

/** The question itself. While the answer is on its way it stays open, so a
 * refusal is always read. */
export function AnswerCard({
	acceptNote,
	accept,
	busy,
	name,
	onClose,
	onReason,
	onSubmit,
	problem,
	reason,
}: Readonly<{
	accept: boolean;
	/** What accepting does, and what it does not. */
	acceptNote: string;
	busy: boolean;
	name: string;
	onClose: () => void;
	onReason: (reason: string) => void;
	onSubmit: (event: FormEvent) => void;
	problem: string | null;
	reason: string;
}>) {
	const verb = accept ? "Accept" : "Decline";
	return (
		<StaffSheet busy={busy} onClose={onClose} title={`${verb} ${name}?`}>
			<form
				className="rn-staffsheet__form"
				data-testid="review-answer"
				onSubmit={onSubmit}
			>
				{accept ? <p>{acceptNote}</p> : null}
				<label>
					{accept ? "A note (optional, they see it)" : "Reason (they see it)"}
					<textarea
						className="rn-input"
						maxLength={APPLICATION_REASON_MAX}
						name="reason"
						onChange={(event) => onReason(event.target.value)}
						rows={3}
						value={reason}
					/>
				</label>
				{problem ? (
					<p className="rn-staffsheet__problem" role="alert">
						{problem}
					</p>
				) : null}
				<div className="rn-staffsheet__buttons">
					<button
						className={`rn-btn rn-btn--${accept ? "blu" : "red"}`}
						disabled={busy}
						type="submit"
					>
						{verb}
					</button>
					<button
						className="rn-btn"
						disabled={busy}
						onClick={onClose}
						type="button"
					>
						Cancel
					</button>
				</div>
			</form>
		</StaffSheet>
	);
}

function AnswerSheet<T extends ReviewItem>({
	acceptNote,
	asking,
	onClose,
	onDone,
	path,
}: Readonly<{
	acceptNote: string;
	asking: Asking<T>;
	onClose: () => void;
	onDone: (words: string) => void;
	path: string;
}>) {
	const { accept, item } = asking;
	const [reason, setReason] = useState("");
	const [problem, setProblem] = useState<string | null>(null);
	const [busy, setBusy] = useState(false);
	const submit = async (event: FormEvent) => {
		event.preventDefault();
		const words = reason.trim();
		if (!accept && words.length < APPLICATION_REASON_MIN) {
			setProblem("Say why, so they know what to change.");
			return;
		}
		setBusy(true);
		setProblem(null);
		const error = await adminWrite(
			`${path}/${encodeURIComponent(item.id)}/answer`,
			{ accept, reason: words }
		);
		setBusy(false);
		if (error) {
			setProblem(error);
			return;
		}
		onDone(`${item.name}: ${accept ? "accepted" : "declined"}.`);
	};
	return (
		<AnswerCard
			accept={accept}
			acceptNote={acceptNote}
			busy={busy}
			name={item.name}
			onClose={onClose}
			onReason={setReason}
			onSubmit={submit}
			problem={problem}
			reason={reason}
		/>
	);
}

function ReviewRow<T extends ReviewItem>({
	children,
	closed,
	item,
	links,
	onAsk,
	tag,
}: Readonly<{
	children: ReactNode;
	/** Why there are no buttons on one that waits. */
	closed: string;
	item: T;
	/** Buttons that only open something. */
	links: ReactNode;
	onAsk: (asking: Asking<T>) => void;
	tag: string;
}>) {
	const zone = useTimeZone();
	const waits = item.status === "open";
	return (
		<Row
			buttons={
				<>
					{links}
					{item.mayAnswer ? (
						<>
							<button
								className="rn-btn rn-btn--sm rn-btn--red"
								data-testid="review-decline"
								onClick={() => onAsk({ accept: false, item })}
								type="button"
							>
								Decline
							</button>
							<button
								className="rn-btn rn-btn--sm rn-btn--blu"
								data-testid="review-accept"
								onClick={() => onAsk({ accept: true, item })}
								type="button"
							>
								Accept
							</button>
						</>
					) : null}
				</>
			}
			face={<StaffFace image={item.image} />}
			stacked
			testId="review-row"
		>
			<p className="rn-staff__name">
				{item.name}
				<span className="rn-tag">{tag}</span>
			</p>
			<Facts facts={[item.steamId, `sent ${shortWhen(item.sentAt, zone)}`]} />
			{children}
			{item.answeredAt ? (
				<p className="rn-staff__note">
					{item.status === "accepted" ? "Accepted" : "Declined"} by{" "}
					{item.answeredBy ?? "staff"}, {shortWhen(item.answeredAt, zone)}
					{item.reason ? `: ${item.reason}` : null}
				</p>
			) : null}
			{waits && !item.mayAnswer ? (
				<p className="rn-staff__note">{closed}</p>
			) : null}
		</Row>
	);
}

export interface ReviewQueueProps<T extends ReviewItem> {
	acceptNote: string;
	children: (item: T) => ReactNode;
	closed: string;
	links?: (item: T) => ReactNode;
	/** Reads the API's answer; lives outside the component. */
	parse: (value: unknown) => ReviewPage<T> | null;
	/** The queue's address on the API; an answer goes to <path>/<id>/answer. */
	path: string;
	tag: (item: T) => string;
	title: string;
}

export function ReviewList<T extends ReviewItem>({
	acceptNote,
	children,
	closed,
	links,
	parse,
	path,
	show,
	tag,
	title,
	onShow,
}: Readonly<
	ReviewQueueProps<T> & { onShow: (show: ReviewShow) => void; show: ReviewShow }
>) {
	const desk = useDesk();
	const [message, setMessage] = useState("");
	const [asking, setAsking] = useState<Asking<T> | null>(null);
	const { data, failed, reload, showMore } = useStaffPages(
		`${path}?show=${show}&limit=${PAGE}`,
		parse
	);
	const close = useCallback(() => {
		setAsking(null);
		// Somebody else may have answered while the sheet was open.
		reload();
	}, [reload]);
	if (!data) {
		return failed ? <LoadFailed onRetry={reload} /> : <LoadWait />;
	}
	return (
		<section className="rn-panel admin-section" data-testid="review-queue">
			<div className="admin-section__heading">
				<h2>{title}</h2>
				<TfDropdown
					label="Show"
					onChange={onShow}
					options={[
						{ label: `Waiting (${data.waiting})`, value: "waiting" },
						{ label: "Answered", value: "answered" },
					]}
					size="sm"
					value={show}
				/>
			</div>
			{failed ? <LoadFailed onRetry={reload} /> : null}
			{message ? (
				<p aria-live="polite" className="rn-staff__message" role="status">
					{message}
				</p>
			) : null}
			{data.items.length === 0 ? (
				<Empty>
					{show === "waiting" ? "Nothing waits." : "No answers yet."}
				</Empty>
			) : (
				<Rows testId="review-rows">
					{data.items.map((item) => (
						<ReviewRow
							closed={closed}
							item={item}
							key={item.id}
							links={links?.(item)}
							onAsk={setAsking}
							tag={tag(item)}
						>
							{children(item)}
						</ReviewRow>
					))}
				</Rows>
			)}
			{data.next === null ? null : (
				<ShowMore onMore={showMore} shown={data.items.length} />
			)}
			{asking ? (
				<AnswerSheet
					acceptNote={acceptNote}
					asking={asking}
					onClose={close}
					onDone={(words) => {
						setMessage(words);
						close();
						desk.refresh();
					}}
					path={path}
				/>
			) : null}
		</section>
	);
}

export function ReviewQueue<T extends ReviewItem>(
	props: Readonly<ReviewQueueProps<T>>
) {
	const router = useRouter();
	const pathname = usePathname();
	const asked = useSearchParams().get("show");
	const show = REVIEW_SHOWS.find((each) => each === asked) ?? "waiting";
	return (
		<ReviewList
			{...props}
			key={show}
			onShow={(next) =>
				router.replace(
					(next === "waiting" ? pathname : `${pathname}?show=${next}`) as Route,
					{ scroll: false }
				)
			}
			show={show}
		/>
	);
}
