"use client";

// Sending a page to friends: the phone's own share sheet where there is one,
// a copied link for Discord and Steam chat (which have no share address), a
// ready post for X, Reddit and Bluesky, and the page's share card as a picture
// to drop anywhere else. The link preview itself comes from the page's
// opengraph-image, so a pasted link always shows the same card.
//
// Facebook, WhatsApp, Telegram and the card wait behind "More", so the strip
// stays one short row: on a wide screen they join the row, on a phone they
// open in the bottom drawer. Every target is a plain link and the card a plain
// fetch of the page's own picture: no third-party script, no tracking. The shared address is the page itself and nothing else: never
// append utm or any other tracking parameter to it.

import { CREDENZA_PHONE } from "@renown/ui/components/credenza";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerTrigger,
} from "@renown/ui/components/drop-drawer";
import { useMediaQuery } from "@renown/ui/hooks/use-media-query";
import { usePathname } from "next/navigation";
import { type ReactNode, useEffect, useId, useRef, useState } from "react";
import { toast } from "sonner";

import { downloadFile } from "@/lib/download-file";
import { SITE_URL } from "@/lib/site";

import { DownloadButton } from "./download-button";
import { playSound } from "./sound";

import "../styles/share.css";

type Props = {
	/** The words of a post, without the link. */
	text: string;
	/** A short label for the share sheet. */
	title: string;
	/** Defaults to this page. Must be a public page with its own card. */
	path?: string;
	className?: string;
	/** Marks only, no names: for a tight spot such as a result panel. */
	compact?: boolean;
};

function XMark() {
	return (
		<svg aria-hidden="true" height="14" viewBox="0 0 24 24" width="14">
			<path
				d="M17.75 3h3.07l-6.7 7.66L22 21h-6.17l-4.83-6.32L5.46 21H2.38l7.17-8.2L2 3h6.33l4.37 5.77L17.75 3Zm-1.08 16.17h1.7L7.4 4.74H5.58l11.09 14.43Z"
				fill="currentColor"
			/>
		</svg>
	);
}

function RedditMark() {
	return (
		<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M22 12.14a2.19 2.19 0 0 0-3.71-1.57 10.7 10.7 0 0 0-5.79-1.83l.99-4.64 3.22.68a1.56 1.56 0 1 0 .16-.77l-3.6-.76a.39.39 0 0 0-.46.3l-1.1 5.18a10.73 10.73 0 0 0-5.87 1.83 2.19 2.19 0 1 0-2.41 3.58 4.3 4.3 0 0 0 0 .66c0 3.37 3.92 6.1 8.76 6.1s8.76-2.73 8.76-6.1a4.3 4.3 0 0 0 0-.66A2.19 2.19 0 0 0 22 12.14ZM7.04 13.7a1.56 1.56 0 1 1 1.56 1.56 1.56 1.56 0 0 1-1.56-1.56Zm8.73 4.13a5.77 5.77 0 0 1-3.77 1.18 5.77 5.77 0 0 1-3.77-1.18.41.41 0 0 1 .58-.58 4.93 4.93 0 0 0 3.19.95 4.93 4.93 0 0 0 3.19-.95.41.41 0 1 1 .58.58Zm-.29-2.57a1.56 1.56 0 1 1 1.56-1.56 1.56 1.56 0 0 1-1.56 1.56Z"
				fill="currentColor"
			/>
		</svg>
	);
}

function BlueskyMark() {
	return (
		<svg aria-hidden="true" height="14" viewBox="0 0 24 24" width="14">
			<path
				d="M5.2 3.6c2.3 1.7 4.8 5.2 5.8 7 .9-1.8 3.4-5.3 5.8-7 1.7-1.2 4.4-2.2 4.4.9 0 .6-.4 5.1-.6 5.8-.7 2.5-3.3 3.2-5.6 2.8 4 .7 5 2.9 2.8 5.2-4.2 4.3-6-1.1-6.5-2.4l-.3-.8-.3.8c-.5 1.3-2.3 6.7-6.5 2.4-2.2-2.3-1.2-4.5 2.8-5.2-2.3.4-4.9-.3-5.6-2.8C1.2 9.6.8 5.1.8 4.5c0-3.1 2.7-2.1 4.4-.9Z"
				fill="currentColor"
			/>
		</svg>
	);
}

function LinkMark() {
	return (
		<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M10.6 13.4a1 1 0 0 1 0-1.4l3.5-3.5a1 1 0 1 1 1.4 1.4L12 13.4a1 1 0 0 1-1.4 0Zm-2.1 6.3a4.5 4.5 0 0 1-3.2-7.7l2.1-2.1a1 1 0 0 1 1.4 1.4l-2.1 2.1a2.5 2.5 0 0 0 3.5 3.5l2.1-2.1a1 1 0 0 1 1.4 1.4l-2.1 2.1a4.5 4.5 0 0 1-3.1 1.4Zm7.5-6.3a1 1 0 0 1-.7-1.7l2.1-2.1a2.5 2.5 0 0 0-3.5-3.5L11.8 8.2a1 1 0 0 1-1.4-1.4l2.1-2.1a4.5 4.5 0 0 1 6.4 6.4l-2.1 2.1a1 1 0 0 1-.8.2Z"
				fill="currentColor"
			/>
		</svg>
	);
}

function FacebookMark() {
	return (
		<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M13.5 21v-7.3h2.5l.4-2.9h-2.9V9c0-.8.2-1.4 1.4-1.4h1.6V5a20 20 0 0 0-2.3-.1c-2.3 0-3.8 1.4-3.8 3.9v2H8v2.9h2.4V21h3.1Z"
				fill="currentColor"
			/>
		</svg>
	);
}

function WhatsAppMark() {
	return (
		<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M12 2.5a9.4 9.4 0 0 0-8.1 14.2L2.5 21.5l4.9-1.3A9.4 9.4 0 1 0 12 2.5Zm0 17.1a7.7 7.7 0 0 1-3.9-1.1l-.3-.2-2.9.8.8-2.8-.2-.3A7.7 7.7 0 1 1 12 19.6Zm4.2-5.8c-.2-.1-1.4-.7-1.6-.8-.2-.1-.4-.1-.5.1l-.7.9c-.1.2-.3.2-.5.1a6.3 6.3 0 0 1-3.1-2.7c-.2-.4.2-.4.7-1.3.1-.2 0-.3 0-.4l-.7-1.7c-.2-.4-.4-.4-.5-.4h-.5a.9.9 0 0 0-.7.3 2.8 2.8 0 0 0-.9 2.1 4.9 4.9 0 0 0 1 2.6 11.2 11.2 0 0 0 4.3 3.8c1.6.7 2.2.7 3 .6a2.6 2.6 0 0 0 1.7-1.2 2.1 2.1 0 0 0 .1-1.2c0-.1-.2-.2-.4-.3Z"
				fill="currentColor"
			/>
		</svg>
	);
}

function TelegramMark() {
	return (
		<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M21.4 4.2 2.9 11.3c-1.3.5-1.2 1.2-.2 1.5l4.7 1.5 1.8 5.6c.2.6.4.8.8.8s.6-.2.9-.5l2.3-2.2 4.8 3.5c.9.5 1.5.2 1.7-.8l3.1-14.7c.3-1.3-.5-1.9-1.4-1.6Zm-3 3.4-8.4 7.6-.3 3.4-1.5-4.8 9.7-6.1c.4-.3.8-.1.5-.1Z"
				fill="currentColor"
			/>
		</svg>
	);
}

function SendMark() {
	return (
		<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M18 16.1a3 3 0 0 0-2 .8l-7.1-4.2a3.3 3.3 0 0 0 0-1.4L16 7.2A3 3 0 1 0 15 5a3.3 3.3 0 0 0 .1.7L8 9.8a3 3 0 1 0 0 4.4l7.1 4.2a2.9 2.9 0 0 0-.1.6 3 3 0 1 0 3-2.9Z"
				fill="currentColor"
			/>
		</svg>
	);
}

function MoreMark() {
	return (
		<svg aria-hidden="true" height="15" viewBox="0 0 24 24" width="15">
			<path
				d="M5 10a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4Zm7 0a2 2 0 1 1 0 4 2 2 0 0 1 0-4Z"
				fill="currentColor"
			/>
		</svg>
	);
}

interface Place {
	href: string;
	label: string;
	mark: ReactNode;
	name: string;
}

/** The link attributes of a place besides its address: a ready post opens in
 * a new tab. */
function placeLink({ label }: Place) {
	return {
		"aria-label": label,
		rel: "noopener noreferrer",
		target: "_blank",
		title: label,
	};
}

const CARD_FILE = "renown-card.png";

/** The page's share card, saved as a picture with the download button
 * (#224): a plate in the row, or a row in the phone's drawer. */
function SaveCard({
	card,
	drawer,
	onDone,
}: {
	card: string;
	drawer?: boolean;
	onDone?: () => void;
}) {
	return (
		<DownloadButton
			className={drawer ? undefined : "sh-btn"}
			fold={!drawer}
			label={<span className="sh-btn__name">Card</span>}
			markClassName={drawer ? "sh-drawer__mark" : undefined}
			name="Save the share card"
			onDone={onDone}
			onDownload={(report) => downloadFile(card, CARD_FILE, report)}
			onError={() =>
				toast.error("Could not save the card. Try again in a moment.")
			}
			role={drawer ? "menuitem" : undefined}
			slot={drawer ? "drop-drawer-item" : undefined}
		/>
	);
}

/** One plate that opens a ready post in a new tab. */
function Target(place: Place) {
	return (
		<a {...placeLink(place)} className="sh-btn" href={place.href}>
			{place.mark}
			{place.name ? (
				<span className="sh-btn__name">{place.name}</span>
			) : null}
		</a>
	);
}

/** On a phone, "More" opens the other places in the site's bottom drawer
 * (@renown/ui DropDrawer, in its tan menu look: the dimmed page, Escape, the
 * tap outside and the swipe down close it). A row is the place's link; a tap
 * follows it and closes the drawer. */
function MoreDrawer({
	card,
	places,
}: {
	card: string;
	places: readonly Place[];
}) {
	const [open, setOpen] = useState(false);
	return (
		<DropDrawer onOpenChange={setOpen} open={open}>
			<DropDrawerTrigger
				aria-label="More places to share"
				className="sh-btn sh-btn--more"
				title="More places to share"
			>
				<MoreMark />
				<span className="sh-btn__name">More</span>
			</DropDrawerTrigger>
			<DropDrawerContent
				drawerClassName="rn-drawer--menu sh-drawer"
				label="More places to share"
			>
				{places.map((place) => (
					// A real link, so the drawer row behaves as the plate does (new
					// tab, saved file); it wears the shared row look by its slot.
					<a
						key={place.name}
						{...placeLink(place)}
						data-slot="drop-drawer-item"
						href={place.href}
						onClick={() => setOpen(false)}
						role="menuitem"
					>
						<span className="sh-drawer__mark">{place.mark}</span>
						<span>{place.name}</span>
					</a>
				))}
				<SaveCard card={card} drawer onDone={() => setOpen(false)} />
			</DropDrawerContent>
		</DropDrawer>
	);
}

export function ShareBar({ className, compact, path, text, title }: Props) {
	const pathname = usePathname();
	const [origin, setOrigin] = useState(SITE_URL);
	const [canShare, setCanShare] = useState(false);
	const [more, setMore] = useState(false);
	const moreId = useId();
	const moreButton = useRef<HTMLButtonElement>(null);
	const phone = useMediaQuery(CREDENZA_PHONE);
	useEffect(() => {
		setOrigin(window.location.origin);
		setCanShare(typeof navigator.share === "function");
	}, []);

	const here = path ?? pathname ?? "/";
	// The page as it is: no utm or other tracking parameters, ever.
	const url = `${origin}${here}`;
	const card = `${here.replace(/\/$/, "")}/opengraph-image`;
	const post = encodeURIComponent(text);
	const link = encodeURIComponent(url);

	async function copy() {
		try {
			await navigator.clipboard.writeText(url);
			playSound("item-paper");
			toast.success("Link copied. Paste it in Discord or Steam chat.");
		} catch {
			toast.error("Could not copy. Copy the address bar instead.");
		}
	}

	async function share() {
		try {
			await navigator.share({ text, title, url });
			playSound("item-paper");
		} catch (error) {
			if (error instanceof DOMException && error.name === "AbortError") {
				return; // The sheet was closed: nothing to say.
			}
			// The sheet could not open: copy the link instead of doing nothing.
			await copy();
		}
	}

	const both = encodeURIComponent(`${text} ${url}`);
	const places: Place[] = [
		{
			href: `https://www.facebook.com/sharer/sharer.php?u=${link}`,
			label: "Share on Facebook",
			mark: <FacebookMark />,
			name: "Facebook",
		},
		{
			href: `https://wa.me/?text=${both}`,
			label: "Send on WhatsApp",
			mark: <WhatsAppMark />,
			name: "WhatsApp",
		},
		{
			href: `https://t.me/share/url?url=${link}&text=${post}`,
			label: "Send on Telegram",
			mark: <TelegramMark />,
			name: "Telegram",
		},
	];

	return (
		// biome-ignore lint/a11y/noNoninteractiveElementInteractions: Escape folds the More plates back; the keys come from the buttons inside
		// biome-ignore lint/a11y/useSemanticElements: a fieldset cannot be a flex row of share buttons
		<div
			aria-label={`Share: ${title}`}
			className={`sh-bar${compact ? " sh-bar--compact" : ""} ${className ?? ""}`}
			onKeyDown={(event) => {
				// On a wide screen Escape folds "More" away and hands focus back
				// to its button; on a phone the drawer does that itself.
				if (event.key === "Escape" && more && !phone) {
					event.stopPropagation();
					setMore(false);
					moreButton.current?.focus();
				}
			}}
			role="group"
		>
			<span className="sh-bar__label">Share</span>
			{canShare ? (
				compact ? (
					<button
						aria-label="Send to a friend"
						className="sh-btn sh-btn--main"
						onClick={share}
						title="Send to a friend"
						type="button"
					>
						<SendMark />
					</button>
				) : (
					<button
						className="rn-btn rn-btn--sm sh-bar__main"
						onClick={share}
						type="button"
					>
						Send to a friend
					</button>
				)
			) : null}
			<button
				aria-label="Copy link, for Discord or Steam chat"
				className="sh-btn"
				onClick={copy}
				title="Copy link, for Discord or Steam chat"
				type="button"
			>
				<LinkMark />
				<span className={compact ? "sh-btn__name" : undefined}>Copy link</span>
			</button>
			<Target
				href={`https://x.com/intent/post?text=${post}&url=${link}`}
				label="Post on X"
				mark={<XMark />}
				// The mark is the name: with it beside the mark it read "X X".
				name=""
			/>
			<Target
				href={`https://www.reddit.com/submit?url=${link}&title=${post}`}
				label="Post on Reddit"
				mark={<RedditMark />}
				name="Reddit"
			/>
			<Target
				href={`https://bsky.app/intent/compose?text=${both}`}
				label="Post on Bluesky"
				mark={<BlueskyMark />}
				name="Bluesky"
			/>
			{phone ? (
				<MoreDrawer card={card} places={places} />
			) : (
				<>
					{/* On a wide screen the extra plates join the row (share.css). */}
					<button
						aria-controls={moreId}
						aria-expanded={more}
						aria-label="More places to share"
						className="sh-btn sh-btn--more"
						onClick={() => setMore((open) => !open)}
						ref={moreButton}
						title="More places to share"
						type="button"
					>
						{/* One name; aria-expanded and the darker plate tell the state. */}
						<MoreMark />
						<span className="sh-btn__name">More</span>
					</button>
					<div className="sh-bar__more" hidden={!more} id={moreId}>
						{places.map((place) => (
							<Target key={place.name} {...place} />
						))}
						<SaveCard card={card} />
					</div>
				</>
			)}
		</div>
	);
}
