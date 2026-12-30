import { workshopPicture, workshopTitle } from "@renown/game-data";
import { z } from "zod";

// One item of the Steam Workshop, as Steam itself describes it. Steam answers
// this without a key. A submission takes its title, picture and owner from
// here and never from the browser.

const DETAILS_URL =
	"https://api.steampowered.com/ISteamRemoteStorage/GetPublishedFileDetails/v1/";
const TIMEOUT_MS = 6000;
/** Team Fortress 2 on Steam. */
const TF2 = 440;

const answerSchema = z.object({
	response: z.object({
		publishedfiledetails: z.array(z.unknown()).min(1),
	}),
});

const itemSchema = z.object({
	banned: z.coerce.number(),
	consumer_app_id: z.number(),
	creator: z.string(),
	preview_url: z.string().optional(),
	publishedfileid: z.string(),
	result: z.literal(1),
	title: z.string(),
	/** 0 is public. */
	visibility: z.number(),
});

export interface WorkshopItem {
	image: string | null;
	/** The Steam account that published it. */
	owner: string;
	title: string;
}

/** The item, null when it is not a public TF2 item, "down" when Steam does
 * not answer. */
export async function readWorkshopItem(
	workshopId: string
): Promise<WorkshopItem | "down" | null> {
	let body: unknown;
	try {
		const response = await fetch(DETAILS_URL, {
			body: new URLSearchParams({
				itemcount: "1",
				"publishedfileids[0]": workshopId,
			}),
			headers: { Accept: "application/json" },
			method: "POST",
			redirect: "error",
			signal: AbortSignal.timeout(TIMEOUT_MS),
		});
		if (!response.ok) {
			return "down";
		}
		body = await response.json();
	} catch {
		return "down";
	}
	const answer = answerSchema.safeParse(body);
	if (!answer.success) {
		return "down";
	}
	const item = itemSchema.safeParse(
		answer.data.response.publishedfiledetails[0]
	);
	if (!item.success) {
		return null;
	}
	const { data } = item;
	const title = workshopTitle(data.title);
	return data.publishedfileid === workshopId &&
		data.consumer_app_id === TF2 &&
		data.banned === 0 &&
		data.visibility === 0 &&
		title
		? { image: workshopPicture(data.preview_url), owner: data.creator, title }
		: null;
}
