"use client";

// /admin/creators: the Workshop items creators sent, in the shared review
// queue. Accepting shows the item on its creator's page and does no more: a
// map joins the servers through the import tool, by hand.

import {
	parseStaffSubmissions,
	type StaffSubmission,
	workshopItemUrl,
} from "@renown/game-data";

import { ItemPicture } from "@/components/creators/creator-parts";

import { type ReviewPage, ReviewQueue } from "./review-queue";

import "../../styles/creators.css";

type QueueItem = Omit<StaffSubmission, "image"> & {
	image: string | null;
	/** The item's own picture; `image` is the creator's face. */
	picture: string | null;
};

function parsePage(value: unknown): ReviewPage<QueueItem> | null {
	const answer = parseStaffSubmissions(value);
	return (
		answer && {
			items: answer.submissions.map((entry) => ({
				...entry,
				image: entry.face,
				picture: entry.image,
			})),
			next: answer.next,
			waiting: answer.waiting,
		}
	);
}

function linksOf(item: QueueItem) {
	return (
		<a
			className="rn-btn rn-btn--sm"
			href={workshopItemUrl(item.workshopId)}
			rel="noopener noreferrer"
			target="_blank"
		>
			Open item
		</a>
	);
}

export function AdminCreatorsPage() {
	return (
		<ReviewQueue
			acceptNote="The item goes on their creator page and they are told at once. It puts no map on a server."
			closed="This one is yours. Another staff member answers it."
			links={linksOf}
			parse={parsePage}
			path="/api/renown/admin/creators"
			tag={() => "Workshop item"}
			title="Workshop items"
		>
			{(item) => (
				<div className="cr-item">
					<ItemPicture image={item.picture} />
					<div>
						<p className="rn-staff__said">{item.title}</p>
						{item.missions ? (
							<p className="rn-staff__note">
								Missions:{" "}
								<a
									href={item.missions}
									rel="noopener noreferrer nofollow"
									target="_blank"
								>
									{item.missions}
								</a>
							</p>
						) : null}
					</div>
				</div>
			)}
		</ReviewQueue>
	);
}
