// Workshop items creators send to Renown (renown.tf/creators/submit): a merc
// sends the Steam Workshop address of an item they published, staff accept or
// decline it by hand on /admin/creators, and an accepted one stands on its
// creator's page. Accepting puts nothing on a game server: a map joins the
// catalog through the import tool (docs/internal/workshop-maps.mdx).

import {
	APPLICATION_STATUSES,
	type ApplicationStatus,
	httpsLink,
} from "./applications";
import { playerNameText } from "./chat";
import { isRecord, positiveWhole } from "./lib/numbers";

/** Days before a declined item may be sent again. */
export const SUBMISSION_WAIT_DAYS = 7;
/** The most items of one merc that wait for an answer. */
export const SUBMISSIONS_WAITING_MAX = 5;
export const SUBMISSION_LINK_MAX = 300;
const TITLE_MAX = 128;

const WORKSHOP_ID = /^[1-9][0-9]{5,19}$/;
/** The start of a copied address, with http, www or nothing before it. */
const STEAM_START = /^(?:https?:\/\/)?(?:www\.)?steamcommunity\.com/i;
const WORKSHOP_PATH = /^\/(?:sharedfiles|workshop)\/filedetails\/?$/;

/** The item's id in a Workshop address, or a bare id; null for the rest. */
export function workshopIdIn(value: unknown): string | null {
	if (typeof value !== "string") {
		return null;
	}
	const text = value.trim();
	if (WORKSHOP_ID.test(text)) {
		return text;
	}
	const link = httpsLink(
		text.replace(STEAM_START, "https://steamcommunity.com"),
		SUBMISSION_LINK_MAX
	);
	if (!link) {
		return null;
	}
	const url = new URL(link);
	const id = url.searchParams.get("id") ?? "";
	return url.hostname === "steamcommunity.com" &&
		WORKSHOP_PATH.test(url.pathname) &&
		WORKSHOP_ID.test(id)
		? id
		: null;
}

/** What a creator sends. */
export interface SubmissionInput {
	/** Where the item's missions are, when they are not in the item. */
	missions: string | null;
	workshopId: string;
}

/** What is wrong with the form's words, for the merc; null when nothing is. */
export function submissionProblem(input: {
	link: string;
	missions: string;
}): string | null {
	if (!workshopIdIn(input.link)) {
		return "Paste the address of your item on the Steam Workshop.";
	}
	return input.missions.trim() &&
		!httpsLink(input.missions, SUBMISSION_LINK_MAX)
		? "The missions link has to start with https://"
		: null;
}

/** A submission the browser sent, cleaned; null when it is not one. */
export function parseSubmissionInput(value: unknown): SubmissionInput | null {
	if (!(isRecord(value) && typeof value.link === "string")) {
		return null;
	}
	const missions = typeof value.missions === "string" ? value.missions : "";
	const workshopId = workshopIdIn(value.link);
	return workshopId && !submissionProblem({ link: value.link, missions })
		? { missions: httpsLink(missions, SUBMISSION_LINK_MAX), workshopId }
		: null;
}

const PICTURE_HOSTS: ReadonlySet<string> = new Set([
	"images.steamusercontent.com",
	"steamuserimages-a.akamaihd.net",
]);

/** A Workshop picture address on Steam's own hosts, or null. */
export function workshopPicture(value: unknown): string | null {
	const link = httpsLink(value, 512);
	return link && PICTURE_HOSTS.has(new URL(link).hostname) ? link : null;
}

/** A Workshop title in one line, without signs that turn text around. */
export function workshopTitle(value: unknown): string {
	return typeof value === "string"
		? value
				.replace(/[\p{Cc}\p{Cf}\s]+/gu, " ")
				.trim()
				.slice(0, TITLE_MAX)
		: "";
}

/** An accepted item, as anybody reads it. */
export interface CreatorItem {
	/** The item's picture on Steam, or null. */
	image: string | null;
	title: string;
	workshopId: string;
}

/** A submission as the merc who sent it reads it. */
export interface Submission extends CreatorItem {
	/** ISO time of the answer; null while it waits. */
	answeredAt: string | null;
	id: string;
	missions: string | null;
	/** What staff wrote with the answer. */
	reason: string;
	sentAt: string;
	status: ApplicationStatus;
}

/** The answer of GET and POST /api/renown/creators/submissions. */
export interface SubmissionsAnswer {
	steamId: string;
	/** The merc's own, newest first. */
	submissions: Submission[];
}

/** A submission as staff read it. */
export interface StaffSubmission extends Submission {
	answeredBy: string | null;
	/** Their picture on Steam. `image` is the item's. */
	face: string | null;
	mayAnswer: boolean;
	name: string;
	steamId: string;
}

/** The answer of GET /api/renown/admin/creators. */
export interface StaffSubmissionsAnswer {
	more: boolean;
	/** What the next page is asked with; null on the last one. */
	next: string | null;
	submissions: StaffSubmission[];
	waiting: number;
}

/** A creator as the public API tells it. Maps and missions are ids of the
 * catalog (workshop.ts). */
export interface CreatorView {
	avatar: string | null;
	items: CreatorItem[];
	maps: string[];
	missions: string[];
	name: string;
	steamId: string;
}

/** The answer of GET /api/renown/creators/:steamId. */
export interface CreatorAnswer {
	/** Null for a merc with nothing in Renown. */
	creator: CreatorView | null;
}

/** One creator in the list of all of them. */
export interface CreatorCount {
	avatar: string | null;
	items: number;
	maps: number;
	missions: number;
	name: string;
	steamId: string;
}

/** The answer of GET /api/renown/creators. */
export interface CreatorsAnswer {
	creators: CreatorCount[];
}

const str = (value: unknown): string | null =>
	typeof value === "string" ? value : null;
const STEAM_64 = /^[0-9]{17}$/;
const steamIdOf = (value: unknown): string | null =>
	typeof value === "string" && STEAM_64.test(value) ? value : null;
const strings = (value: unknown): string[] =>
	Array.isArray(value) ? value.flatMap((each) => str(each) ?? []) : [];

function parseItem(value: unknown): CreatorItem | null {
	const workshopId = isRecord(value) ? workshopIdIn(value.workshopId) : null;
	const title = isRecord(value) ? workshopTitle(value.title) : "";
	return isRecord(value) && workshopId && title
		? { image: workshopPicture(value.image), title, workshopId }
		: null;
}

function parseSubmission(value: unknown): Submission | null {
	const item = parseItem(value);
	if (!(item && isRecord(value))) {
		return null;
	}
	const id = str(value.id);
	const sentAt = str(value.sentAt);
	const status = APPLICATION_STATUSES.find((each) => each === value.status);
	return id && sentAt && status
		? {
				...item,
				answeredAt: str(value.answeredAt),
				id,
				missions: httpsLink(value.missions, SUBMISSION_LINK_MAX),
				reason: str(value.reason) ?? "",
				sentAt,
				status,
			}
		: null;
}

/** A merc's own submissions, or null when the answer is not one. */
export function parseSubmissionsAnswer(
	value: unknown
): SubmissionsAnswer | null {
	const steamId = isRecord(value) ? steamIdOf(value.steamId) : null;
	return isRecord(value) && steamId && Array.isArray(value.submissions)
		? {
				steamId,
				submissions: value.submissions.flatMap(
					(entry) => parseSubmission(entry) ?? []
				),
			}
		: null;
}

function parseStaffSubmission(value: unknown): StaffSubmission | null {
	const submission = parseSubmission(value);
	const steamId = isRecord(value) ? steamIdOf(value.steamId) : null;
	return submission && steamId && isRecord(value)
		? {
				...submission,
				answeredBy: playerNameText(value.answeredBy),
				face: str(value.face),
				mayAnswer: value.mayAnswer === true,
				name: playerNameText(value.name) ?? "",
				steamId,
			}
		: null;
}

/** The staff queue's answer, or null when it is not one. */
export function parseStaffSubmissions(
	value: unknown
): StaffSubmissionsAnswer | null {
	return isRecord(value) && Array.isArray(value.submissions)
		? {
				more: value.more === true,
				next: str(value.next),
				submissions: value.submissions.flatMap(
					(entry) => parseStaffSubmission(entry) ?? []
				),
				waiting: positiveWhole(value.waiting),
			}
		: null;
}

/** One creator's answer, or null when it is not one. */
export function parseCreatorAnswer(value: unknown): CreatorAnswer | null {
	if (!(isRecord(value) && "creator" in value)) {
		return null;
	}
	const { creator } = value;
	if (creator === null) {
		return { creator: null };
	}
	const steamId = isRecord(creator) ? steamIdOf(creator.steamId) : null;
	return isRecord(creator) && steamId
		? {
				creator: {
					avatar: str(creator.avatar),
					items: Array.isArray(creator.items)
						? creator.items.flatMap((entry) => parseItem(entry) ?? [])
						: [],
					maps: strings(creator.maps),
					missions: strings(creator.missions),
					name: playerNameText(creator.name) ?? steamId,
					steamId,
				},
			}
		: null;
}

/** The list of creators, or null when it is not one. */
export function parseCreatorsAnswer(value: unknown): CreatorsAnswer | null {
	return isRecord(value) && Array.isArray(value.creators)
		? {
				creators: value.creators.flatMap((entry) => {
					const steamId = isRecord(entry) ? steamIdOf(entry.steamId) : null;
					return isRecord(entry) && steamId
						? [
								{
									avatar: str(entry.avatar),
									items: positiveWhole(entry.items),
									maps: positiveWhole(entry.maps),
									missions: positiveWhole(entry.missions),
									name: playerNameText(entry.name) ?? steamId,
									steamId,
								},
							]
						: [];
				}),
			}
		: null;
}
