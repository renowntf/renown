"use client";

// The one dropdown of renown.tf: a dark bar with the choice and a white
// triangle that opens a list under it, like the "Party invite mode" box of
// TF2's Matchmaking Settings. Every picker on the site uses it instead of the
// browser's own select. It is a select-only combobox: arrow keys, Page Up and
// Down, Home and End move, typing jumps to an option, Enter or Space picks,
// Escape closes without closing the dialog around it.

import {
	type KeyboardEvent,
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
	typeaheadIndex,
	typedCharacter,
} from "./tf-dropdown-keys";
import { type DropdownOption, dropdownSections } from "./tf-dropdown-sections";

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
	const [open, setOpen] = useState(false);
	const [up, setUp] = useState(false);
	const [active, setActive] = useState(0);
	const root = useRef<HTMLDivElement>(null);
	const box = useRef<HTMLButtonElement>(null);
	const list = useRef<HTMLUListElement>(null);
	const typed = useRef({ at: 0, text: "" });
	const chosen = options.findIndex((option) => option.value === value);
	const nameId = labelId ?? `${id}-label`;

	useEffect(() => {
		if (!open) {
			return;
		}
		const away = (event: PointerEvent) => {
			if (!root.current?.contains(event.target as Node)) {
				setOpen(false);
			}
		};
		document.addEventListener("pointerdown", away);
		return () => document.removeEventListener("pointerdown", away);
	}, [open]);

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
		const box = root.current?.getBoundingClientRect();
		const below = box ? window.innerHeight - box.bottom : LIST_ROOM;
		setUp(box !== undefined && below < LIST_ROOM && box.top > below);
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
			<button
				aria-activedescendant={open ? `${id}-${active}` : undefined}
				aria-controls={`${id}-list`}
				aria-expanded={open}
				aria-haspopup="listbox"
				aria-labelledby={`${nameId} ${id}-value`}
				className="tf-drop__box"
				disabled={disabled}
				id={givenId}
				onClick={toggle}
				onKeyDown={onKeyDown}
				ref={box}
				role="combobox"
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
			{open ? (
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
