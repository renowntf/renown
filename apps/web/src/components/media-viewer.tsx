"use client";

/**
 * The one full-screen viewer for pictures on the site, built on ramka
 * (@ramka/react).
 *
 * - <MediaViewer items> wraps the triggers of one gallery and renders the
 *   viewer.
 * - <MediaThumb item> is a ready trigger: the picture on the page that opens
 *   its item. Extra children (an expand mark) sit beside the picture.
 *
 * The look lives in styles/media-viewer.css (`--mv-*`, from the site's own
 * tokens). The icons are the site's lucide set.
 */

// biome-ignore lint/performance/noNamespaceImport: ramka documents its parts as the Lightbox namespace
import * as Lightbox from "@ramka/react/lightbox";
import { ChevronLeft, ChevronRight, X, ZoomIn, ZoomOut } from "lucide-react";
import Image from "next/image";
import {
	type CSSProperties,
	type ReactNode,
	useCallback,
	useState,
} from "react";

import "../styles/media-viewer.css";

export interface MediaItem {
	/** Real alt text. Shown as the caption only when no caption is given. */
	alt: string;
	/** Real caption text only; never invent one. */
	caption?: string;
	height?: number;
	/** Unique within the gallery. */
	id: string;
	src: string;
	/** The file's own width and height. Without them the viewer reads the
	 * loaded file's size. */
	width?: number;
}

const LABELS = {
	carousel: "carousel",
	close: "Close",
	imageViewer: "Image viewer",
	next: "Next",
	previous: "Previous",
	slide: "slide",
	slides: "Pictures",
	thumbnails: "Thumbnails",
	zoomIn: "Zoom in",
	zoomOut: "Zoom out",
};

const THUMBNAIL_MIN = 4;

/** Keeps the picture the viewer will close onto in view as the item changes,
 * so the close lands on it. The page moves under the backdrop. */
const SCROLL_TO_TRIGGER = [
	{ behavior: "instant", block: "center", type: "onChange" },
	{ behavior: "instant", block: "center", type: "onOpenComplete" },
] as const;

/** Keeps the caption off the picture: writes the bottom row's laid-out height
 * (caption, counter, thumbnails) to --mv-bottom-row on the viewer, and
 * media-viewer.css keeps that much room plus a gap under every slide, so the
 * picture shrinks to fit above a caption of any number of lines. Measured on
 * each resize, never a fixed guess. */
function measureBottomRow(row: HTMLDivElement | null) {
	const viewer = row?.parentElement;
	if (!(row && viewer)) {
		return;
	}
	const observer = new ResizeObserver(([entry]) => {
		const height = entry?.borderBoxSize[0]?.blockSize ?? row.offsetHeight;
		viewer.style.setProperty("--mv-bottom-row", `${Math.ceil(height)}px`);
	});
	observer.observe(row);
	return () => observer.disconnect();
}

interface Size {
	height: number;
	width: number;
}

function validSize(width?: number, height?: number): Size | undefined {
	return width && height && width > 0 && height > 0
		? { height, width }
		: undefined;
}

/** The box ramka lays out. The stored size wins; without one, the file's own
 * size once it loads (cached images fire no load event, so the ref checks
 * `complete` too). Never a made-up shape, so a picture is never stretched. */
function useMediaSize(item: MediaItem) {
	const stored = validSize(item.width, item.height);
	const [natural, setNatural] = useState<Size | undefined>(undefined);
	const read = useCallback((img: HTMLImageElement) => {
		const found = validSize(img.naturalWidth, img.naturalHeight);
		if (found) {
			setNatural(found);
		}
	}, []);
	const imgRef = useCallback(
		(img: HTMLImageElement | null) => {
			if (stored || !img) {
				return;
			}
			if (img.complete) {
				read(img);
			} else {
				img.addEventListener("load", () => read(img), { once: true });
			}
		},
		[stored, read]
	);
	return { imgRef, size: stored ?? natural, stored };
}

function MediaSlide({
	item,
	index,
	total,
}: {
	item: MediaItem;
	index: number;
	total: number;
}) {
	const { size, stored, imgRef } = useMediaSize(item);
	return (
		<Lightbox.Slide className="mv-slide">
			<Lightbox.Item
				aria-label={`${index + 1} of ${total}`}
				aria-roledescription={LABELS.slide}
				caption={item.caption || item.alt || undefined}
				index={index}
				itemId={item.id}
			>
				<Lightbox.Zoom>
					<Lightbox.Media
						className="mv-media"
						height={size?.height}
						width={size?.width}
					>
						{stored ? (
							// Sized by the optimiser to the screen; never larger than
							// the file, so zoom shows the file's own detail.
							<Image
								alt={item.alt}
								draggable={false}
								height={stored.height}
								sizes="100vw"
								src={item.src}
								width={stored.width}
							/>
						) : (
							// biome-ignore lint/performance/noImgElement: without a stored size the viewer reads the file's own size from the plain img
							// biome-ignore lint/correctness/useImageSize: the size is read from the loaded file and given to Lightbox.Media
							<img
								alt={item.alt}
								draggable={false}
								ref={imgRef}
								src={item.src}
							/>
						)}
					</Lightbox.Media>
				</Lightbox.Zoom>
			</Lightbox.Item>
		</Lightbox.Slide>
	);
}

function Thumbnail({
	item,
	index,
	total,
}: {
	item: MediaItem;
	index: number;
	total: number;
}) {
	const stored = validSize(item.width, item.height);
	return (
		<Lightbox.Thumbnail
			aria-label={`${item.alt} (${index + 1} of ${total})`}
			className="mv-thumb"
			index={index}
		>
			{stored ? (
				<Image
					alt=""
					draggable={false}
					height={stored.height}
					sizes="120px"
					src={item.src}
					width={stored.width}
				/>
			) : (
				// biome-ignore lint/performance/noImgElement: a small thumbnail of a file with no stored size
				// biome-ignore lint/correctness/useImageSize: sized by the .mv-thumb box; the file has no stored size
				<img alt="" draggable={false} src={item.src} />
			)}
		</Lightbox.Thumbnail>
	);
}

export function MediaViewer({
	items,
	children,
}: {
	items: MediaItem[];
	children: ReactNode;
}) {
	const many = items.length > 1;

	if (items.length === 0) {
		return <>{children}</>;
	}

	return (
		<Lightbox.Root
			scrollTriggerIntoView={[...SCROLL_TO_TRIGGER]}
			viewTransition="snappy"
		>
			{children}
			<Lightbox.Portal className="mv-portal">
				<Lightbox.Backdrop className="mv-backdrop" />
				<Lightbox.Content
					aria-label={LABELS.imageViewer}
					className="mv-content"
					data-many={many || undefined}
				>
					<div className="mv-top mv-chrome">
						<Lightbox.ZoomOut
							aria-label={LABELS.zoomOut}
							className="mv-control"
						>
							<ZoomOut aria-hidden="true" />
						</Lightbox.ZoomOut>
						<Lightbox.ZoomIn aria-label={LABELS.zoomIn} className="mv-control">
							<ZoomIn aria-hidden="true" />
						</Lightbox.ZoomIn>
						<Lightbox.Close aria-label={LABELS.close} className="mv-control">
							<X aria-hidden="true" />
						</Lightbox.Close>
					</div>

					<Lightbox.Slides
						aria-label={LABELS.slides}
						aria-roledescription={LABELS.carousel}
						className="mv-slides"
					>
						{items.map((item, index) => (
							<MediaSlide
								index={index}
								item={item}
								key={item.id}
								total={items.length}
							/>
						))}
					</Lightbox.Slides>

					{many ? (
						<>
							<Lightbox.Previous
								aria-label={LABELS.previous}
								className="mv-control mv-nav mv-prev mv-chrome"
							>
								<ChevronLeft aria-hidden="true" />
							</Lightbox.Previous>
							<Lightbox.Next
								aria-label={LABELS.next}
								className="mv-control mv-nav mv-next mv-chrome"
							>
								<ChevronRight aria-hidden="true" />
							</Lightbox.Next>
						</>
					) : null}

					<div className="mv-bottom mv-chrome" ref={measureBottomRow}>
						<Lightbox.Caption className="mv-caption" />
						{many ? (
							<Lightbox.Counter className="mv-counter">
								{({ current, total }) => `${current} of ${total}`}
							</Lightbox.Counter>
						) : null}
						{items.length >= THUMBNAIL_MIN ? (
							<Lightbox.ThumbnailGroup
								aria-label={LABELS.thumbnails}
								className="mv-thumbs"
							>
								{items.map((item, index) => (
									<Thumbnail
										index={index}
										item={item}
										key={item.id}
										total={items.length}
									/>
								))}
							</Lightbox.ThumbnailGroup>
						) : null}
					</div>
				</Lightbox.Content>
			</Lightbox.Portal>
		</Lightbox.Root>
	);
}

/** The picture on the page that opens its item in the enclosing MediaViewer.
 * The item needs its width and height here: the page lays the picture out
 * before it loads. */
export function MediaThumb({
	item,
	sizes,
	className,
	imgClassName,
	imgStyle,
	label,
	children,
}: {
	item: MediaItem & Size;
	/** The picture's width on the page, as next/image takes it. */
	sizes: string;
	className?: string;
	imgClassName?: string;
	imgStyle?: CSSProperties;
	/** Accessible name when the picture's alt is not enough. */
	label?: string;
	/** Shown beside the picture inside the trigger, e.g. an expand mark. */
	children?: ReactNode;
}) {
	return (
		<Lightbox.Trigger
			aria-label={label}
			className={className ? `mv-trigger ${className}` : "mv-trigger"}
			itemId={item.id}
		>
			{({ imageRef }) => (
				<>
					<Image
						alt={item.alt}
						className={imgClassName}
						draggable={false}
						height={item.height}
						loading="lazy"
						ref={imageRef}
						sizes={sizes}
						src={item.src}
						style={imgStyle}
						width={item.width}
					/>
					{children}
				</>
			)}
		</Lightbox.Trigger>
	);
}
