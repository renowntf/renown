"use client";

// A TF2-style dropdown: a dark bar with the choice and a white triangle that
// opens a list under it, like the "Party invite mode" box of TF2's
// Matchmaking Settings. It is a select-only combobox: arrow keys, Home and
// End move, Enter or Space picks, Escape closes without closing the dialog
// around it.

import { type KeyboardEvent, useEffect, useId, useRef, useState } from "react";

import "../../styles/tf-dropdown.css";

export interface DropdownOption<V extends string> {
	label: string;
	value: V;
}

/** Where an arrow, Home or End key moves the active option; null for other keys. */
function movedIndex(key: string, active: number, last: number): number | null {
	switch (key) {
		case "ArrowDown":
			return Math.min(last, active + 1);
		case "ArrowUp":
			return Math.max(0, active - 1);
		case "End":
			return last;
		case "Home":
			return 0;
		default:
			return null;
	}
}

export function TfDropdown<V extends string>({
	label,
	onChange,
	options,
	value,
}: {
	label: string;
	onChange: (value: V) => void;
	options: readonly DropdownOption<V>[];
	value: V;
}) {
	const id = useId();
	const [open, setOpen] = useState(false);
	const [active, setActive] = useState(0);
	const root = useRef<HTMLDivElement>(null);
	const chosen = Math.max(
		0,
		options.findIndex((option) => option.value === value)
	);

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

	function show() {
		setActive(chosen);
		setOpen(true);
	}

	function pick(index: number) {
		const option = options[index];
		if (option) {
			onChange(option.value);
		}
		setOpen(false);
	}

	function onKeyDown(event: KeyboardEvent) {
		const moved = movedIndex(event.key, active, options.length - 1);
		if (moved !== null) {
			event.preventDefault();
			if (open) {
				setActive(moved);
			} else {
				show();
			}
			return;
		}
		if (event.key === "Enter" || event.key === " ") {
			event.preventDefault();
			if (open) {
				pick(active);
			} else {
				show();
			}
			return;
		}
		if (event.key === "Escape" && open) {
			// Only the list closes, not the dialog it stands in.
			event.preventDefault();
			event.stopPropagation();
			setOpen(false);
			return;
		}
		if (event.key === "Tab") {
			setOpen(false);
		}
	}

	return (
		<div className={`tf-drop ${open ? "is-open" : ""}`} ref={root}>
			<span className="tf-drop__label" id={`${id}-label`}>
				{label}
			</span>
			<button
				aria-activedescendant={open ? `${id}-${active}` : undefined}
				aria-controls={`${id}-list`}
				aria-expanded={open}
				aria-haspopup="listbox"
				aria-labelledby={`${id}-label ${id}-value`}
				className="tf-drop__box"
				onClick={() => (open ? setOpen(false) : show())}
				onKeyDown={onKeyDown}
				role="combobox"
				type="button"
			>
				<span id={`${id}-value`}>{options[chosen]?.label}</span>
				<i aria-hidden="true" className="tf-drop__arrow" />
			</button>
			{open ? (
				<ul
					aria-labelledby={`${id}-label`}
					className="tf-drop__list"
					id={`${id}-list`}
					// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: the WAI-ARIA select-only combobox pattern, a ul listbox of li options
					role="listbox"
				>
					{options.map((option, index) => (
						// biome-ignore lint/a11y/useKeyWithClickEvents: the combobox button takes the keys for the list
						// biome-ignore lint/a11y/useFocusableInteractive: focus stays on the combobox button (aria-activedescendant), as the pattern asks
						<li
							aria-selected={index === chosen}
							className={index === active ? "is-active" : ""}
							id={`${id}-${index}`}
							key={option.value}
							onClick={() => pick(index)}
							onPointerEnter={() => setActive(index)}
							// biome-ignore lint/a11y/noNoninteractiveElementToInteractiveRole: an option of the listbox pattern above
							role="option"
						>
							{option.label}
						</li>
					))}
				</ul>
			) : null}
		</div>
	);
}
