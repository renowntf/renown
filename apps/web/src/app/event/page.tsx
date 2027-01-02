import type { Metadata } from "next";

import { BreadcrumbJsonLd } from "@/components/json-ld";
import RenownPortal from "@/components/renown-portal";
import { eventRunning } from "@/lib/season-event-load";

import { eventMeta, eventNames } from "./event-meta";

const TITLE = "Smissmas event";

/** Built again at most every five minutes, so its words follow the event. */
export const revalidate = 300;

export async function generateMetadata(): Promise<Metadata> {
	return eventMeta(await eventRunning(), TITLE);
}

export default async function EventPage() {
	const { crumb, heading } = eventNames(await eventRunning(), TITLE);
	return (
		<>
			<BreadcrumbJsonLd
				trail={[
					{ name: "Home", path: "/" },
					{ name: crumb, path: "/event" },
				]}
			/>
			<RenownPortal heading={heading} initialTab="season" />
		</>
	);
}
