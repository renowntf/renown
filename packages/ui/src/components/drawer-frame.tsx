"use client";

// The one bottom drawer of the site: what every dialog, sheet, popover and
// menu opens in on a phone (credenza.tsx, drop-drawer.tsx). It floats as a
// card over a dimmed page, slides up from the bottom, and goes away on a
// swipe down, a tap outside or Escape. It opens at most half the screen tall
// (owner, 12 Dec 2026; the --rn-sheet-max token). One with more to show than
// that is pulled up to nearly the whole screen and down again, by a finger
// anywhere on it or a tap on its handle (#1225; hooks/use-drawer-levels.ts).
// At both heights the handle, the header and the footer stay put while the
// body scrolls between them. Built on Base UI's Drawer, inside a Drawer.Root.
// Positions and motion live here; the look comes from the className.
//
// A drawer and a dropdown menu are drawn at the end of the page, outside the
// app's own root element, so they miss what that root hands down (the font,
// the text colour, every rule written under its class). OverlayLook, set once
// around the app, gives each of them the classes that bring those back.

import { Drawer } from "@base-ui/react/drawer";
import { useDrawerLevels } from "@renown/ui/hooks/use-drawer-levels";
import { cn } from "@renown/ui/lib/utils";
import { createContext, type ReactNode, useContext } from "react";

const EASE = "ease-[cubic-bezier(0.32,0.72,0,1)]";

/** Over the site's own layers (the dock, the chat, the veils), under the
 * crate opening and the media viewer. */
const LAYER = "z-[120]";

interface Look {
	/** Classes for every bottom drawer. */
	drawer?: string;
	/** Classes for every dropdown menu on a wide screen. */
	menu?: string;
}

const LookContext = createContext<Look>({});

/** The classes every drawer and every dropdown menu under it starts from. */
export function OverlayLook({
	children,
	drawer,
	menu,
}: Look & { children: ReactNode }) {
	return (
		<LookContext.Provider value={{ drawer, menu }}>
			{children}
		</LookContext.Provider>
	);
}

export function useOverlayLook(): Look {
	return useContext(LookContext);
}

const HANDLE =
	"mx-auto mt-2.5 mb-2 block h-1.5 w-11 shrink-0 rounded-full bg-current opacity-35";

/** The bar on top of the drawer. Where there is a second height it is the
 * button for it, with room for a thumb around it. */
function Handle({
	full,
	onToggle,
	slot,
	tall,
}: {
	full: boolean;
	onToggle: () => void;
	slot: string;
	tall: boolean;
}) {
	return tall ? (
		<button
			aria-expanded={full}
			aria-label={full ? "Make smaller" : "Make taller"}
			className={cn(
				HANDLE,
				"relative cursor-pointer border-0 p-0 before:absolute before:-inset-x-8 before:-top-2.5 before:-bottom-3 before:content-['']"
			)}
			data-slot={`${slot}-handle`}
			onClick={onToggle}
			type="button"
		/>
	) : (
		<span aria-hidden="true" className={HANDLE} data-slot={`${slot}-handle`} />
	);
}

interface FrameProps {
	children: ReactNode;
	className?: string;
	/** Actions that stay put under the body while it scrolls. */
	footer?: ReactNode;
	/** What stays put over the body while it scrolls. */
	header?: ReactNode;
	/** The data-slot prefix, so each owner can style its own parts. */
	slot?: string;
}

export function DrawerFrame(props: FrameProps) {
	// What the portal holds is new each time the drawer opens, and so is its
	// height.
	return (
		<Drawer.Portal>
			<Frame {...props} />
		</Drawer.Portal>
	);
}

function Frame({
	children,
	className,
	footer,
	header,
	slot = "credenza",
}: FrameProps) {
	const look = useOverlayLook();
	const { level, ref, tall, toggle } = useDrawerLevels();
	return (
		<>
			<Drawer.Backdrop
				className={cn(
					"fixed inset-0 bg-black/65 transition-opacity duration-[450ms] [opacity:calc(1-var(--drawer-swipe-progress,0))] data-swiping:duration-0 motion-reduce:transition-none data-ending-style:[opacity:0] data-starting-style:[opacity:0]",
					LAYER,
					EASE
				)}
				data-slot={`${slot}-backdrop`}
			/>
			{/* 8px off the sides and the bottom, above the phone's home bar, all
			    four corners rounded. */}
			<Drawer.Viewport
				className={cn(
					"fixed inset-0 flex items-end justify-center px-2 pb-[calc(8px+env(safe-area-inset-bottom,0px))]",
					LAYER
				)}
				data-slot={`${slot}-viewport`}
			>
				<Drawer.Popup
					className={cn(
						"relative flex max-h-[var(--rn-sheet-max,50dvh)] w-full flex-col overflow-hidden rounded-[18px] outline-none transition-transform duration-[450ms] [transform:translateY(var(--drawer-swipe-movement-y,0px))] data-swiping:select-none data-ending-style:duration-[calc(var(--drawer-swipe-strength,1)*400ms)] motion-reduce:transition-none data-ending-style:[transform:translateY(calc(100%+8px+env(safe-area-inset-bottom,0px)))] data-starting-style:[transform:translateY(calc(100%+8px+env(safe-area-inset-bottom,0px)))]",
						EASE,
						look.drawer,
						className
					)}
					data-level={level}
					data-mode="drawer"
					data-slot={`${slot}-content`}
					ref={ref}
				>
					<Handle
						full={level === "full"}
						onToggle={toggle}
						slot={slot}
						tall={tall}
					/>
					{header === undefined ? null : (
						<div className="shrink-0" data-slot={`${slot}-header`}>
							{header}
						</div>
					)}
					<Drawer.Content
						className="min-h-0 overflow-y-auto overscroll-contain"
						data-slot={`${slot}-body`}
					>
						{children}
					</Drawer.Content>
					{footer === undefined ? null : (
						<div className="shrink-0" data-slot={`${slot}-footer`}>
							{footer}
						</div>
					)}
				</Drawer.Popup>
			</Drawer.Viewport>
		</>
	);
}
