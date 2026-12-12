"use client";

// Credenza: one piece of content in the right container for the screen. On a
// phone it is a drawer that slides up from the bottom and swipes away; on a
// wider screen a centred dialog, or, with `desktop="inline"`, the content
// right where it is written, for a surface that already draws its own panel
// there (the ConTracker's card on its glass). Built on Base UI's Dialog and
// Drawer, so it adds no package. Positions and motion live here; the look
// comes from the className each part is given.

import { Dialog } from "@base-ui/react/dialog";
import { Drawer } from "@base-ui/react/drawer";
import { useMediaQuery } from "@renown/ui/hooks/use-media-query";
import { cn } from "@renown/ui/lib/utils";
import { createContext, type ReactNode, useContext } from "react";

/** Where the site turns into its phone layout. */
export const CREDENZA_PHONE = "(max-width: 760px)";

type CredenzaMode = "dialog" | "drawer" | "inline";

const Mode = createContext<CredenzaMode>("dialog");

/** Which container the content gets. */
export function credenzaMode(
	phone: boolean,
	desktop: "dialog" | "inline"
): CredenzaMode {
	return phone ? "drawer" : desktop;
}

/** The mode the nearest Credenza picked, for parts that differ by screen. */
export function useCredenzaMode(): CredenzaMode {
	return useContext(Mode);
}

const EASE = "ease-[cubic-bezier(0.32,0.72,0,1)]";

function Credenza({
	children,
	desktop = "dialog",
	onOpenChange,
	open,
	query = CREDENZA_PHONE,
}: {
	children: ReactNode;
	/** What a wide screen gets: a dialog, or the content in place. */
	desktop?: "dialog" | "inline";
	onOpenChange: (open: boolean) => void;
	open: boolean;
	/** The media query that means a phone. */
	query?: string;
}) {
	const mode = credenzaMode(useMediaQuery(query), desktop);
	if (mode === "drawer") {
		return (
			<Mode.Provider value="drawer">
				<Drawer.Root
					onOpenChange={onOpenChange}
					open={open}
					swipeDirection="down"
				>
					{children}
				</Drawer.Root>
			</Mode.Provider>
		);
	}
	if (mode === "dialog") {
		return (
			<Mode.Provider value="dialog">
				<Dialog.Root onOpenChange={onOpenChange} open={open}>
					{children}
				</Dialog.Root>
			</Mode.Provider>
		);
	}
	return <Mode.Provider value="inline">{children}</Mode.Provider>;
}

function CredenzaContent({
	children,
	className,
	footer,
}: {
	children: ReactNode;
	className?: string;
	/** Actions that stay put under the content while it scrolls. */
	footer?: ReactNode;
}) {
	const mode = useCredenzaMode();
	if (mode === "inline") {
		return (
			<>
				{children}
				{footer}
			</>
		);
	}
	if (mode === "drawer") {
		return (
			<Drawer.Portal>
				<Drawer.Backdrop
					className={cn(
						"fixed inset-0 z-50 bg-black/65 transition-opacity duration-[450ms] [opacity:calc(1-var(--drawer-swipe-progress,0))] data-swiping:duration-0 motion-reduce:transition-none data-ending-style:[opacity:0] data-starting-style:[opacity:0]",
						EASE
					)}
					data-slot="credenza-backdrop"
				/>
				{/* The drawer floats as a card: 8px off the sides and the bottom,
				    above the phone's home bar, all four corners rounded. It is at
				    most half the screen tall (owner, 12 Dec 2026): the handle and
				    the footer stay put while the body scrolls between them. */}
				<Drawer.Viewport
					className="fixed inset-0 z-50 flex items-end justify-center px-2 pb-[calc(8px+env(safe-area-inset-bottom,0px))]"
					data-slot="credenza-viewport"
				>
					<Drawer.Popup
						className={cn(
							"relative flex max-h-[50dvh] w-full flex-col overflow-hidden rounded-[18px] outline-none transition-transform duration-[450ms] [transform:translateY(var(--drawer-swipe-movement-y,0px))] data-swiping:select-none data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*400ms)] motion-reduce:transition-none data-ending-style:[transform:translateY(calc(100%+8px+env(safe-area-inset-bottom,0px)))] data-starting-style:[transform:translateY(calc(100%+8px+env(safe-area-inset-bottom,0px)))]",
							EASE,
							className
						)}
						data-slot="credenza-content"
					>
						<span
							aria-hidden="true"
							className="mx-auto mt-2.5 mb-2 h-1.5 w-11 shrink-0 rounded-full bg-current opacity-35"
							data-slot="credenza-handle"
						/>
						<Drawer.Content
							className="min-h-0 overflow-y-auto overscroll-contain"
							data-slot="credenza-body"
						>
							{children}
						</Drawer.Content>
						{footer === undefined ? null : (
							<div className="shrink-0" data-slot="credenza-footer">
								{footer}
							</div>
						)}
					</Drawer.Popup>
				</Drawer.Viewport>
			</Drawer.Portal>
		);
	}
	return (
		<Dialog.Portal>
			<Dialog.Backdrop
				className="fixed inset-0 z-50 bg-black/65 transition-opacity duration-200 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none"
				data-slot="credenza-backdrop"
			/>
			<Dialog.Popup
				className={cn(
					"fixed top-1/2 left-1/2 z-50 max-h-[85dvh] w-[min(34rem,calc(100vw-2rem))] -translate-x-1/2 -translate-y-1/2 overflow-y-auto outline-none transition-[opacity,scale] duration-200 data-ending-style:scale-95 data-starting-style:scale-95 data-ending-style:opacity-0 data-starting-style:opacity-0 motion-reduce:transition-none",
					className
				)}
				data-slot="credenza-content"
			>
				{children}
				{footer}
			</Dialog.Popup>
		</Dialog.Portal>
	);
}

/** The content's name for screen readers and its heading. In place, the
 * surface already names it, so nothing is added. */
function CredenzaTitle({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const mode = useCredenzaMode();
	if (mode === "inline") {
		return null;
	}
	const Title = mode === "drawer" ? Drawer.Title : Dialog.Title;
	return (
		<Title className={className} data-slot="credenza-title">
			{children}
		</Title>
	);
}

function CredenzaDescription({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const mode = useCredenzaMode();
	if (mode === "inline") {
		return null;
	}
	const Description =
		mode === "drawer" ? Drawer.Description : Dialog.Description;
	return (
		<Description className={className} data-slot="credenza-description">
			{children}
		</Description>
	);
}

/** Closes the drawer or dialog. In place there is nothing to close, so it
 * is left out. */
function CredenzaClose({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const mode = useCredenzaMode();
	if (mode === "inline") {
		return null;
	}
	const Close = mode === "drawer" ? Drawer.Close : Dialog.Close;
	return (
		<Close className={className} data-slot="credenza-close">
			{children}
		</Close>
	);
}

export {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaDescription,
	CredenzaTitle,
};
