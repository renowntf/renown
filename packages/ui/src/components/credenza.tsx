"use client";

// Credenza: one piece of content in the right container for the screen. On a
// phone it is always the site's bottom drawer (drawer-frame.tsx). On a wider
// screen it is what `desktop` says:
// - "dialog": a centred dialog.
// - "panel": the surface's own panel, right where it is written and only
//   while open (a popover under its button, a list under its box, a sheet at
//   the side). The surface's CSS places and draws it; the Credenza closes it
//   on Escape and on a press outside.
// - "inline": the content in place, open or not, for a surface that decides
//   by itself what to show there (the ConTracker's card on its glass).
// Built on Base UI's Dialog and Drawer, so it adds no package. Positions and
// motion live here; the look comes from the className each part is given.
// Menus have their own pair: drop-drawer.tsx.

import { Dialog } from "@base-ui/react/dialog";
import { Drawer } from "@base-ui/react/drawer";
import { DrawerFrame } from "@renown/ui/components/drawer-frame";
import { useBackCloses } from "@renown/ui/hooks/use-back";
import { useMediaQuery } from "@renown/ui/hooks/use-media-query";
import { cn } from "@renown/ui/lib/utils";
import {
	type ComponentProps,
	createContext,
	type ReactNode,
	type RefObject,
	useContext,
	useEffect,
	useRef,
	useState,
} from "react";

/** Where the site turns into its phone layout. */
export const CREDENZA_PHONE = "(max-width: 760px)";

type CredenzaDesktop = "dialog" | "inline" | "panel";
type CredenzaMode = CredenzaDesktop | "drawer";

interface CredenzaState {
	mode: CredenzaMode;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	panel: RefObject<HTMLDivElement | null> | null;
}

const State = createContext<CredenzaState>({
	mode: "dialog",
	onOpenChange: () => undefined,
	open: false,
	panel: null,
});

/** Which container the content gets. */
export function credenzaMode(
	phone: boolean,
	desktop: CredenzaDesktop
): CredenzaMode {
	return phone ? "drawer" : desktop;
}

/** The mode the nearest Credenza picked, for parts that differ by screen. */
export function useCredenzaMode(): CredenzaMode {
	return useContext(State).mode;
}

/** True on a phone, where every Credenza is the bottom drawer. For a surface
 * that must know before it renders its Credenza. False on the server and
 * while the page hydrates. */
export function useCredenzaPhone(query: string = CREDENZA_PHONE): boolean {
	return useMediaQuery(query);
}

/** A panel in place closes on Escape and on a press outside it and outside
 * `anchor` (the button that opens it, or the box around both). */
function usePanelDismiss({
	anchor,
	enabled,
	onOpenChange,
	panel,
}: {
	anchor: RefObject<HTMLElement | null> | undefined;
	enabled: boolean;
	onOpenChange: (open: boolean) => void;
	panel: RefObject<HTMLDivElement | null>;
}) {
	useEffect(() => {
		if (!enabled) {
			return;
		}
		const onKey = (event: KeyboardEvent) => {
			if (event.key === "Escape" && !event.defaultPrevented) {
				// Taken: the page's own Escape (back, the menu) must not run too.
				event.preventDefault();
				onOpenChange(false);
			}
		};
		const onPointer = (event: PointerEvent) => {
			const { target } = event;
			if (!(target instanceof Node)) {
				return;
			}
			if (
				panel.current?.contains(target) ||
				anchor?.current?.contains(target)
			) {
				return;
			}
			onOpenChange(false);
		};
		document.addEventListener("keydown", onKey);
		document.addEventListener("pointerdown", onPointer);
		return () => {
			document.removeEventListener("keydown", onKey);
			document.removeEventListener("pointerdown", onPointer);
		};
	}, [anchor, enabled, onOpenChange, panel]);
}

/** For a surface that is on the page only while it is open (its owner
 * renders it or not). It opens right after it arrives and tells `onClose`
 * once it has left, so the drawer and the dialog still move in and out.
 * Spread the result on the Credenza; `close` is for the surface's own Close
 * button. */
export function useArrivingCredenza(onClose: () => void) {
	const [open, setOpen] = useState(false);
	const done = useRef(onClose);
	done.current = onClose;
	const [handlers] = useState(() => ({
		close: () => setOpen(false),
		onClosed: () => done.current(),
		onOpenChange: setOpen,
	}));
	useEffect(() => {
		setOpen(true);
	}, []);
	return { ...handlers, open };
}

/** Tells `onClosed` when content with no closing motion (a panel, content in
 * place) goes from open to closed. */
function useClosedNow(
	enabled: boolean,
	open: boolean,
	onClosed: (() => void) | undefined
) {
	const was = useRef(open);
	const tell = useRef(onClosed);
	tell.current = onClosed;
	useEffect(() => {
		if (enabled && was.current && !open) {
			tell.current?.();
		}
		was.current = open;
	}, [enabled, open]);
}

function Credenza({
	anchor,
	children,
	desktop = "dialog",
	dismiss = true,
	held = false,
	onClosed,
	onOpenChange,
	open,
	query = CREDENZA_PHONE,
}: {
	/** For a panel: what a press may land on without closing it, besides the
	 * panel itself. Give the button that opens it, or the box around both. */
	anchor?: RefObject<HTMLElement | null>;
	children: ReactNode;
	/** What a wide screen gets: a dialog, the surface's own panel while open,
	 * or the content in place. */
	desktop?: CredenzaDesktop;
	/** For a panel: close on Escape and on a press outside. Off for a surface
	 * that has its own rules there. */
	dismiss?: boolean;
	/** The visitor cannot close it for now: what it sent is on its way. The
	 * owner still can. */
	held?: boolean;
	/** Called once the content has closed and its closing motion is over. */
	onClosed?: () => void;
	onOpenChange: (open: boolean) => void;
	open: boolean;
	/** The media query that means a phone. */
	query?: string;
}) {
	const mode = credenzaMode(useMediaQuery(query), desktop);
	const panel = useRef<HTMLDivElement | null>(null);
	const change = (next: boolean) => {
		if (next || !held) {
			onOpenChange(next);
		}
	};
	// On a phone, Back closes the drawer and the page stays.
	useBackCloses(mode === "drawer" && open, () => onOpenChange(false), held);
	usePanelDismiss({
		anchor,
		enabled: mode === "panel" && open && dismiss && !held,
		onOpenChange,
		panel,
	});
	useClosedNow(mode === "panel" || mode === "inline", open, onClosed);
	const state: CredenzaState = { mode, onOpenChange: change, open, panel };
	const complete = (now: boolean) => {
		if (!now) {
			onClosed?.();
		}
	};
	if (mode === "drawer") {
		return (
			<State.Provider value={state}>
				<Drawer.Root
					onOpenChange={change}
					onOpenChangeComplete={complete}
					open={open}
					swipeDirection="down"
				>
					{children}
				</Drawer.Root>
			</State.Provider>
		);
	}
	if (mode === "dialog") {
		return (
			<State.Provider value={state}>
				<Dialog.Root
					onOpenChange={change}
					onOpenChangeComplete={complete}
					open={open}
				>
					{children}
				</Dialog.Root>
			</State.Provider>
		);
	}
	return <State.Provider value={state}>{children}</State.Provider>;
}

function CredenzaContent({
	children,
	className,
	drawerClassName,
	footer,
	header,
	panelProps,
}: {
	children: ReactNode;
	/** The look, in every container. */
	className?: string;
	/** More classes for the phone's drawer only. */
	drawerClassName?: string;
	/** Actions that stay put under the content while it scrolls. */
	footer?: ReactNode;
	/** What stays put over the content while it scrolls. */
	header?: ReactNode;
	/** For a panel in place: its role, its name and the rest of its
	 * attributes. The drawer and the dialog bring their own. */
	panelProps?: Omit<ComponentProps<"div">, "children" | "className" | "ref">;
}) {
	const { mode, open, panel } = useContext(State);
	if (mode === "inline") {
		return (
			<>
				{header}
				{children}
				{footer}
			</>
		);
	}
	if (mode === "panel") {
		return open ? (
			<div
				{...panelProps}
				className={className}
				data-mode="panel"
				data-slot="credenza-content"
				ref={panel}
			>
				{header}
				{children}
				{footer}
			</div>
		) : null;
	}
	if (mode === "drawer") {
		return (
			<DrawerFrame
				className={cn(className, drawerClassName)}
				footer={footer}
				header={header}
			>
				{children}
			</DrawerFrame>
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
				data-mode="dialog"
				data-slot="credenza-content"
			>
				{header}
				{children}
				{footer}
			</Dialog.Popup>
		</Dialog.Portal>
	);
}

/** The content's name for screen readers and its heading: the drawer's or
 * the dialog's title, a plain heading in a panel. Content in place is named
 * by its surface, so nothing is added there. */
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
	if (mode === "panel") {
		return (
			<h2 className={className} data-slot="credenza-title">
				{children}
			</h2>
		);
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
	if (mode === "panel") {
		return (
			<p className={className} data-slot="credenza-description">
				{children}
			</p>
		);
	}
	const Description =
		mode === "drawer" ? Drawer.Description : Dialog.Description;
	return (
		<Description className={className} data-slot="credenza-description">
			{children}
		</Description>
	);
}

/** Closes the drawer, the dialog or the panel. Content in place has nothing
 * to close, so there it is left out. */
function CredenzaClose({
	children,
	className,
	...rest
}: Omit<ComponentProps<"button">, "type">) {
	const { mode, onOpenChange } = useContext(State);
	if (mode === "inline") {
		return null;
	}
	if (mode === "panel") {
		return (
			<button
				{...rest}
				className={className}
				data-slot="credenza-close"
				onClick={(event) => {
					rest.onClick?.(event);
					onOpenChange(false);
				}}
				type="button"
			>
				{children}
			</button>
		);
	}
	const Close = mode === "drawer" ? Drawer.Close : Dialog.Close;
	return (
		<Close {...rest} className={className} data-slot="credenza-close">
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
