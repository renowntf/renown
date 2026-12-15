"use client";

// DropDrawer: one menu in the right container for the screen. On a wide
// screen it is a dropdown menu under its trigger (Base UI's Menu: arrow keys,
// Escape, a press outside). On a phone it is the site's bottom drawer
// (drawer-frame.tsx), with a submenu as a page of its own and a Back row to
// leave it. The parts are the same either way, after the DropDrawer pattern
// (github.com/jiaweing/DropDrawer). Positions and motion live here; the look
// comes from the className each part is given. Dialogs, sheets and popovers
// have their own pair: credenza.tsx.

import { Drawer } from "@base-ui/react/drawer";
import { Menu } from "@base-ui/react/menu";
import { CREDENZA_PHONE } from "@renown/ui/components/credenza";
import {
	DrawerFrame,
	useOverlayLook,
} from "@renown/ui/components/drawer-frame";
import { useBackCloses } from "@renown/ui/hooks/use-back";
import { useMediaQuery } from "@renown/ui/hooks/use-media-query";
import { cn } from "@renown/ui/lib/utils";
import {
	type ComponentProps,
	createContext,
	type MouseEvent,
	type ReactNode,
	useContext,
	useId,
	useState,
} from "react";
import { createPortal } from "react-dom";

type DropDrawerMode = "drawer" | "menu";

interface Pages {
	/** Where the open page is drawn. */
	host: HTMLElement | null;
	/** The ids of the submenus walked into, the open one last. */
	path: string[];
	setHost: (host: HTMLElement | null) => void;
	setPath: (path: string[]) => void;
}

const Mode = createContext<DropDrawerMode>("menu");
const PagesContext = createContext<Pages>({
	host: null,
	path: [],
	setHost: () => undefined,
	setPath: () => undefined,
});
const SubContext = createContext<{ id: string; label: string }>({
	id: "",
	label: "",
});

/** "drawer" on a phone, "menu" on a wider screen. */
export function useDropDrawerMode(): DropDrawerMode {
	return useContext(Mode);
}

function DropDrawer({
	children,
	onOpenChange,
	open,
	query = CREDENZA_PHONE,
}: {
	children: ReactNode;
	onOpenChange?: (open: boolean) => void;
	/** Leave out to let the trigger hold the state. */
	open?: boolean;
	/** The media query that means a phone. */
	query?: string;
}) {
	const phone = useMediaQuery(query);
	const [path, setPath] = useState<string[]>([]);
	const [host, setHost] = useState<HTMLElement | null>(null);
	// The drawer's open state is held here when the owner leaves it to the
	// trigger, so Back can close it.
	const [shown, setShown] = useState(false);
	const isOpen = open ?? shown;
	const change = (next: boolean) => {
		setShown(next);
		onOpenChange?.(next);
	};
	useBackCloses(phone && isOpen, () => change(false));
	if (phone) {
		return (
			<Mode.Provider value="drawer">
				<PagesContext.Provider value={{ host, path, setHost, setPath }}>
					{/* Shut, the drawer goes back to its first page. */}
					<Drawer.Root
						onOpenChange={change}
						onOpenChangeComplete={(nowOpen) => {
							if (!nowOpen) {
								setPath([]);
							}
						}}
						open={isOpen}
						swipeDirection="down"
					>
						{children}
					</Drawer.Root>
				</PagesContext.Provider>
			</Mode.Provider>
		);
	}
	return (
		<Mode.Provider value="menu">
			<Menu.Root modal={false} onOpenChange={onOpenChange} open={open}>
				{children}
			</Menu.Root>
		</Mode.Provider>
	);
}

/** The button that opens the menu. It is a real button either way; a tap
 * opens it as a click does. */
function DropDrawerTrigger({
	children,
	...rest
}: Omit<ComponentProps<"button">, "type">) {
	const mode = useDropDrawerMode();
	const Trigger = mode === "drawer" ? Drawer.Trigger : Menu.Trigger;
	return (
		<Trigger {...rest} data-slot="drop-drawer-trigger">
			{children}
		</Trigger>
	);
}

function DropDrawerContent({
	align = "start",
	alignOffset = 0,
	children,
	className,
	drawerClassName,
	footer,
	label,
	side = "bottom",
	sideOffset = 4,
}: {
	/** On a wide screen: how the menu lines up with its trigger. */
	align?: "center" | "end" | "start";
	alignOffset?: number;
	children: ReactNode;
	/** The menu's look on a wide screen. */
	className?: string;
	/** The drawer's look on a phone. */
	drawerClassName?: string;
	/** On a phone: what stays put under the rows while they scroll. */
	footer?: ReactNode;
	/** The menu's name, read out and, on a phone, shown over the rows. */
	label: string;
	/** On a wide screen: which side of the trigger the menu opens on. */
	side?: "bottom" | "left" | "right" | "top";
	sideOffset?: number;
}) {
	const mode = useDropDrawerMode();
	const look = useOverlayLook();
	const { path, setHost } = useContext(PagesContext);
	if (mode === "menu") {
		return (
			<Menu.Portal>
				<Menu.Positioner
					align={align}
					alignOffset={alignOffset}
					className="isolate z-50 outline-none"
					side={side}
					sideOffset={sideOffset}
				>
					<Menu.Popup
						aria-label={label}
						className={cn("outline-none", look.menu, className)}
						data-mode="menu"
						data-slot="drop-drawer-content"
					>
						{children}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		);
	}
	const deep = path.length > 0;
	return (
		<DrawerFrame
			className={drawerClassName}
			footer={footer}
			header={
				<Drawer.Title
					className={deep ? "sr-only" : undefined}
					data-slot="drop-drawer-title"
				>
					{label}
				</Drawer.Title>
			}
			slot="drop-drawer"
		>
			<div data-slot="drop-drawer-page" hidden={deep} role="menu">
				{children}
			</div>
			<div data-slot="drop-drawer-subpage" hidden={!deep} ref={setHost} />
		</DrawerFrame>
	);
}

/** One row. A click runs it and closes the menu, unless `closeOnClick` is
 * off. In the drawer a row may name its own role (a picker's rows are
 * `menuitemradio` with `aria-checked`). */
function DropDrawerItem({
	children,
	className,
	closeOnClick = true,
	disabled,
	onClick,
	...rest
}: Omit<ComponentProps<"button">, "onClick" | "type"> & {
	closeOnClick?: boolean;
	onClick?: (event: MouseEvent<HTMLElement>) => void;
}) {
	const mode = useDropDrawerMode();
	if (mode === "menu") {
		return (
			<Menu.Item
				className={className}
				closeOnClick={closeOnClick}
				data-slot="drop-drawer-item"
				disabled={disabled}
				nativeButton
				onClick={onClick}
				render={<button {...rest} type="button" />}
			>
				{children}
			</Menu.Item>
		);
	}
	if (closeOnClick) {
		return (
			<Drawer.Close
				{...rest}
				className={className}
				data-slot="drop-drawer-item"
				disabled={disabled}
				onClick={onClick}
				role={rest.role ?? "menuitem"}
			>
				{children}
			</Drawer.Close>
		);
	}
	return (
		<button
			{...rest}
			className={className}
			data-slot="drop-drawer-item"
			disabled={disabled}
			onClick={onClick}
			role={rest.role ?? "menuitem"}
			type="button"
		>
			{children}
		</button>
	);
}

function DropDrawerGroup({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const mode = useDropDrawerMode();
	if (mode === "menu") {
		return (
			<Menu.Group className={className} data-slot="drop-drawer-group">
				{children}
			</Menu.Group>
		);
	}
	return (
		// biome-ignore lint/a11y/useSemanticElements: a fieldset cannot hold menu rows
		<div className={className} data-slot="drop-drawer-group" role="group">
			{children}
		</div>
	);
}

/** A heading over a group's rows. Inside a DropDrawerGroup. */
function DropDrawerLabel({
	children,
	className,
}: {
	children: ReactNode;
	className?: string;
}) {
	const mode = useDropDrawerMode();
	if (mode === "menu") {
		return (
			<Menu.GroupLabel className={className} data-slot="drop-drawer-label">
				{children}
			</Menu.GroupLabel>
		);
	}
	return (
		<div className={className} data-slot="drop-drawer-label">
			{children}
		</div>
	);
}

function DropDrawerSeparator({ className }: { className?: string }) {
	const mode = useDropDrawerMode();
	if (mode === "menu") {
		return (
			<Menu.Separator className={className} data-slot="drop-drawer-separator" />
		);
	}
	return <hr className={className} data-slot="drop-drawer-separator" />;
}

/** A submenu: its trigger row and its rows. On a wide screen it opens beside
 * its row; on a phone it takes the drawer over as a page. */
function DropDrawerSub({
	children,
	label,
}: {
	children: ReactNode;
	/** The submenu's name, shown on the phone's Back row. */
	label: string;
}) {
	const mode = useDropDrawerMode();
	const id = useId();
	if (mode === "menu") {
		return <Menu.SubmenuRoot>{children}</Menu.SubmenuRoot>;
	}
	return (
		<SubContext.Provider value={{ id, label }}>{children}</SubContext.Provider>
	);
}

function DropDrawerSubTrigger({
	children,
	className,
	disabled,
}: {
	children: ReactNode;
	className?: string;
	disabled?: boolean;
}) {
	const mode = useDropDrawerMode();
	const pages = useContext(PagesContext);
	const sub = useContext(SubContext);
	if (mode === "menu") {
		return (
			<Menu.SubmenuTrigger
				className={className}
				data-slot="drop-drawer-sub-trigger"
				disabled={disabled}
			>
				{children}
			</Menu.SubmenuTrigger>
		);
	}
	return (
		<button
			aria-haspopup="menu"
			className={className}
			data-slot="drop-drawer-sub-trigger"
			disabled={disabled}
			onClick={() => pages.setPath([...pages.path, sub.id])}
			role="menuitem"
			type="button"
		>
			{children}
		</button>
	);
}

function DropDrawerSubContent({
	backClassName,
	children,
	className,
}: {
	/** The look of the phone's Back row. */
	backClassName?: string;
	children: ReactNode;
	className?: string;
}) {
	const mode = useDropDrawerMode();
	const look = useOverlayLook();
	const pages = useContext(PagesContext);
	const sub = useContext(SubContext);
	if (mode === "menu") {
		return (
			<Menu.Portal>
				<Menu.Positioner className="isolate z-50 outline-none" sideOffset={2}>
					<Menu.Popup
						className={cn("outline-none", look.menu, className)}
						data-mode="menu"
						data-slot="drop-drawer-sub-content"
					>
						{children}
					</Menu.Popup>
				</Menu.Positioner>
			</Menu.Portal>
		);
	}
	const depth = pages.path.indexOf(sub.id);
	if (depth === -1 || pages.host === null) {
		return null;
	}
	// A page deeper than this one is open: keep this one mounted, out of
	// sight, so the deeper one can still draw.
	const top = depth === pages.path.length - 1;
	return createPortal(
		<div
			aria-label={sub.label}
			className={className}
			data-slot="drop-drawer-sub-content"
			hidden={!top}
			role="menu"
		>
			<button
				className={backClassName}
				data-slot="drop-drawer-back"
				onClick={() => pages.setPath(pages.path.slice(0, depth))}
				type="button"
			>
				<span aria-hidden="true">&lsaquo;</span> {sub.label}
			</button>
			{children}
		</div>,
		pages.host
	);
}

export {
	DropDrawer,
	DropDrawerContent,
	DropDrawerGroup,
	DropDrawerItem,
	DropDrawerLabel,
	DropDrawerSeparator,
	DropDrawerSub,
	DropDrawerSubContent,
	DropDrawerSubTrigger,
	DropDrawerTrigger,
};
