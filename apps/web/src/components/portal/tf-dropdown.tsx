"use client";

// The one dropdown of renown.tf: a dark bar with the choice and a white
// triangle that opens a list under it, like the "Party invite mode" box of
// TF2's Matchmaking Settings. Every picker on the site uses it instead of the
// browser's own select. It is a select-only combobox: arrow keys, Page Up and
// Down, Home and End move, typing jumps to an option, Enter or Space picks,
// Escape closes without closing the dialog around it.
// On a phone the same box opens the site's bottom drawer instead of the list
// (DropDrawer): the label on top, one row a thumb can hit per option, a check
// on the chosen one. The drawer brings its own Escape, tap outside and swipe.

import { useCredenzaPhone } from "@renown/ui/components/credenza";
import {
	DropDrawer,
	DropDrawerContent,
	DropDrawerGroup,
	DropDrawerItem,
	DropDrawerLabel,
} from "@renown/ui/components/drop-drawer";
import {
	type KeyboardEvent,
	useDeferredValue,
	useEffect,
	useId,
	useLayoutEffect,
	useRef,
	useState,
} from "react";

import "../../styles/tf-dropdown.css";

import {
	dropdownKey,
	openingIndex,
	rowScrollTop,
	typeaheadIndex,
	typedCharacter,
} from "./tf-dropdown-keys";
import {
	type DropdownOption,
	dropdownSections,
	openingRows,
} from "./tf-dropdown-sections";

export type { DropdownOption } from "./tf-dropdown-sections";

const TYPE_PAUSE_MS = 700;
/** Room the list wants below the box before it opens upward instead. */
const LIST_ROOM = 260;

export function TfDropdown<V extends string>({
	className,
	disabled = false,
	emptyLabel,
	hideLabel = false,
	id: givenId,
	label,
	labelId,
	onChange,
	options,
	size = "md",
	value,
}: {
	className?: string;
	disabled?: boolean;
	/** Words on the box while nothing is picked, such as "Pick a region". */
	emptyLabel?: string;
	/** Keep the label for screen readers only. */
	hideLabel?: boolean;
	/** Id for the box, so an outside label can point at it. */
	id?: string;
	label: string;
	/** Id of a visible label the page already draws; no label is added then. */
	labelId?: string;
	onChange: (value: V) => void;
	options: readonly DropdownOption<V>[];
	size?: "md" | "sm";
	value: V | null;
}) {
	const id = useId();
	const phone = useCredenzaPhone();
	const [open, setOpen] = useState(false);
	const [up, setUp] = useState(false);
	const [active, setActive] = useState(0);
	const root = useRef<HTMLDivElement>(null);
	const box = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLUListElement>(null);
	const typed = useRef({ at: 0, text: "" });
	const chosen = options.findIndex((option) => option.value === value);
	const nameId = labelId ?? `${id}-label`;

	// The drawer is drawn outside the box and closes itself on a tap outside.
	useEffect(() => {
		if (!open || phone) {
			return;
		}
		const away = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) {
				setOpen(false);
			}
		};
		document.addEventListener("pointerdown", away);
		return () => document.removeEventListener("pointerdown", away);
	}, [open, phone]);

	// A list wider than its box hangs from the box's right edge when it would
	// run off the screen.
	useLayoutEffect(() => {
		const element = list.current;
		if (!(open && element)) {
			return;
		}
		element.classList.remove("is-end");
		if (element.getBoundingClientRect().right > window.innerWidth - 8) {
			element.classList.add("is-end");
		}
	}, [open]);

	// The active option stays in view while the keys walk a long list.
	useLayoutEffect(() => {
		if (!open) {
			return;
		}
		const row = list.current?.querySelector<HTMLElement>(
			`[data-index="${active}"]`
		);
		row?.scrollIntoView({ block: "nearest" });
	}, [active, open]);

	function show(at: number) {
		const rect = root.current?.getBoundingClientRect();
		const below = rect ? window.innerHeight - rect.bottom : LIST_ROOM;
		setUp(rect !== undefined && below < LIST_ROOM && rect.top > below);
		setActive(at);
		setOpen(true);
	}

	function toggle() {
		if (open) {
			setOpen(false);
			return;
		}
		show(openingIndex({ active, chosen, count: options.length, open }));
	}

	function pick(index: number) {
		const option = options[index];
		if (option && option.value !== value) {
			onChange(option.value);
		}
		setOpen(false);
	}

	// A click or tap on a row lands on no focusable element, so the focus
	// would drop to the page; it goes back to the box, as after a key.
	function pickByPointer(index: number) {
		pick(index);
		box.current?.focus({ preventScroll: true });
	}

	function typeAhead(letter: string) {
		const now = Date.now();
		const text =
			now - typed.current.at > TYPE_PAUSE_MS
				? letter
				: typed.current.text + letter;
		typed.current = { at: now, text };
		const found = typeaheadIndex(
			options.map((option) => option.label),
			text,
			open ? active : chosen
		);
		if (found < 0) {
			return;
		}
		if (open) {
			setActive(found);
		} else {
			show(found);
		}
	}

	function onKeyDown(event: KeyboardEvent) {
		const typing =
			typed.current.text !== "" &&
			Date.now() - typed.current.at <= TYPE_PAUSE_MS;
		const letter = typedCharacter(event, typing);
		if (letter !== null) {
			event.preventDefault();
			typeAhead(letter);
			return;
		}
		const step = dropdownKey(
			{ active, chosen, count: options.length, open },
			event.key
		);
		if (step.handled) {
			event.preventDefault();
		}
		if (step.stop) {
			event.stopPropagation();
		}
		if (step.pick !== null) {
			pick(step.pick);
			return;
		}
		if (step.open && !open) {
			show(step.active);
			return;
		}
		setActive(step.active);
		setOpen(step.open);
	}

	const classes = [
		"tf-drop",
		size === "sm" ? "tf-drop--sm" : "",
		open ? "is-open" : "",
		up ? "is-up" : "",
		className ?? "",
	]
		.filter(Boolean)
		.join(" ");

	const row = (index: number, option: DropdownOption<V>) => (
		<DropRow
			active={index === active}
			chosen={index === chosen}
			id={`${id}-${index}`}
			index={index}
			key={option.value}
			label={option.label}
			onHover={setActive}
			onPick={pickByPointer}
		/>
	);

	return (
		<div className={classes} ref={root}>
			{labelId ? null : (
				<span
					className={hideLabel ? "tf-drop__label is-hidden" : "tf-drop__label"}
					id={nameId}
				>
					{label}
				</span>
			)}
			{/* On a phone the box is a plain button that opens a menu drawer;
			    the combobox keys belong to the list under it on a wider screen. */}
			<button
				{...boxPattern({
					active,
					id,
					onKeyDown,
					open,
					phone,
					show: () => setOpen(true),
					toggle,
				})}
				aria-expanded={open}
				aria-labelledby={`${nameId} ${id}-value`}
				className="tf-drop__box"
				disabled={disabled}
				id={givenId}
				ref={box}
				type="button"
			>
				<span
					className={chosen < 0 ? "tf-drop__value is-empty" : "tf-drop__value"}
					id={`${id}-value`}
				>
					{chosen < 0 ? (emptyLabel ?? label) : options[chosen]?.label}
				</span>
				<i aria-hidden="true" className="tf-drop__arrow" />
			</button>
			{phone ? (
				<DropDrawer onOpenChange={setOpen} open={open}>
					<DrawerRows
						chosen={chosen}
						label={label}
						onPick={pick}
						options={options}
					/>
				</DropDrawer>
			) : null}
			{open && !phone ? (
				<ul
					aria-labelledby={nameId}
					className="tf-drop__list"
					id={`${id}-list`}
					ref={list}
					// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the WAI-ARIA select-only combobox pattern, a ul listbox of li options
					role="listbox"
				>
					{dropdownSections(options).map((section) =>
						section.group === null ? (
							section.items.map(({ index, option }) => row(index, option))
						) : (
							<li
								className="tf-drop__group"
								key={`group-${section.first}`}
								role="presentation"
							>
								<span
									className="tf-drop__group-name"
									id={`${id}-group-${section.first}`}
								>
									{section.group}
								</span>
								{/* biome-ignore lint/a11y/useSemanticElements: a group of options inside the listbox pattern, which a fieldset cannot be */}
								<ul
									aria-labelledby={`${id}-group-${section.first}`}
									role="group"
								>
									{section.items.map(({ index, option }) => row(index, option))}
								</ul>
							</li>
						)
					)}
				</ul>
			) : null}
		</div>
	);
}

/** What the box says it opens: the menu drawer on a phone; on a wider
 * screen the combobox's listbox, and then the box takes the list's keys. */
function boxPattern({
	active,
	id,
	onKeyDown,
	open,
	phone,
	show,
	toggle,
}: {
	active: number;
	id: string;
	onKeyDown: (event: KeyboardEvent) => void;
	open: boolean;
	phone: boolean;
	show: () => void;
	toggle: () => void;
}) {
	if (phone) {
		return { "aria-haspopup": "menu" as const, onClick: show };
	}
	return {
		"aria-activedescendant": open ? `${id}-${active}` : undefined,
		"aria-controls": `${id}-list`,
		"aria-haspopup": "listbox" as const,
		onClick: toggle,
		onKeyDown,
		role: "combobox",
	};
}

function DropRow({
	active,
	chosen,
	id,
	index,
	label,
	onHover,
	onPick,
}: {
	active: boolean;
	chosen: boolean;
	id: string;
	index: number;
	label: string;
	onHover: (index: number) => void;
	onPick: (index: number) => void;
}) {
	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: the combobox button takes the keys for the list
		// biome-ignore lint/a11y/useFocusableInteractive: focus stays on the combobox button (aria-activedescendant), as the pattern asks
		<li
			aria-selected={chosen}
			className={active ? "is-active" : ""}
			data-index={index}
			id={id}
			onClick={(event) => {
				// Inside a <label>, the click would reach the box again and
				// reopen the list.
				event.preventDefault();
				onPick(index);
			}}
			onPointerEnter={() => onHover(index)}
			// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: an option of the listbox pattern
			role="option"
		>
			{label}
		</li>
	);
}

/** The chosen row starts in view when the list is longer than the drawer,
 * in the middle of it so the options round it show too. */
function showChosen(row: HTMLElement | null) {
	const body = row?.closest<HTMLElement>('[data-slot="drop-drawer-body"]');
	if (!(row && body)) {
		return;
	}
	body.scrollTop = rowScrollTop({
		bodyHeight: body.clientHeight,
		rowHeight: row.offsetHeight,
		rowTop:
			row.getBoundingClientRect().top -
			body.getBoundingClientRect().top +
			body.scrollTop,
	});
}

/** The options in the phone's menu drawer. */
function DrawerRows<V extends string>({
	label,
	...rows
}: {
	chosen: number;
	label: string;
	onPick: (index: number) => void;
	options: readonly DropdownOption<V>[];
}) {
	return (
		<DropDrawerContent
			drawerClassName="rn-drawer--menu tf-drop-drawer"
			label={label}
		>
			<MenuRows {...rows} />
		</DropDrawerContent>
	);
}

/** The options as rows, under the same group headings as the list. They are
 * there only while the drawer is open. A long list comes in two goes: the
 * rows in view answer the tap, and the rest follows once they are drawn. */
function MenuRows<V extends string>({
	chosen,
	onPick,
	options,
}: {
	chosen: number;
	onPick: (index: number) => void;
	options: readonly DropdownOption<V>[];
}) {
	const chosenRow = useRef<HTMLButtonElement>(null);
	const whole = useDeferredValue(true, false);
	const { from, to } = whole
		? { from: 0, to: options.length }
		: openingRows(options.length, chosen);

	// biome-ignore lint/correctness/useExhaustiveDependencies: rows that come in above the chosen one push it down
	useLayoutEffect(() => {
		showChosen(chosenRow.current);
	}, [chosen, from]);

	const row = (index: number, option: DropdownOption<V>) => (
		<DropDrawerItem
			aria-checked={index === chosen}
			// onPick closes the drawer itself, so a row is a plain button.
			closeOnClick={false}
			// The list's rows made no sound; only the box clicks.
			data-sound="none"
			key={option.value}
			onClick={() => onPick(index)}
			ref={index === chosen ? chosenRow : undefined}
			role="menuitemradio"
		>
			<span className="tf-drop-drawer__name">{option.label}</span>
			{index === chosen ? (
				<svg
					aria-hidden="true"
					className="tf-drop-drawer__check"
					viewBox="0 0 24 24"
				>
					<path d="M9.2 16.6 4.8 12.2l-2 2 6.4 6.4L21.2 8.6l-2-2z" />
				</svg>
			) : null}
		</DropDrawerItem>
	);
	return dropdownSections(options).map((section) => {
		const rows = section.items
			.filter(({ index }) => index >= from && index < to)
			.map(({ index, option }) => row(index, option));
		if (section.group === null || rows.length === 0) {
			return rows;
		}
		return (
			<DropDrawerGroup key={`group-${section.first}`}>
				<DropDrawerLabel>{section.group}</DropDrawerLabel>
				{rows}
			</DropDrawerGroup>
		);
	});
}
