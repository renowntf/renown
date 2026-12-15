"use client";

// The "?" beside a playlist's name (owner, 13 Dec 2026), on the lobby's order
// sheet and on each band of the mission board: a paper card that says how
// the mode plays. Every line is read from the playlist's own definition and
// modifier pools in game-data, so it says what the servers run.
//
// On a wide screen it is the browser's own popover beside the button: it
// opens above the mission picker's modal dialog, closes on Esc, a click
// outside or its Close button, and needs no library. The card is moved out
// of the name's heading (a portal) so the heading's own rules, like
// .pl-sheet__head p, do not reach it; into the picker's dialog when there is
// one, since the page outside a modal dialog is inert. On a phone a tap
// opens the same card in the site's bottom drawer (the shared Credenza), the
// head on top and the link to the full rules at the foot while the rest
// scrolls (styles/mode-help.css).

import type { PlaylistDefinition } from "@renown/game-data";
import { possibleModifiers } from "@renown/game-data";
import {
	Credenza,
	CredenzaClose,
	CredenzaContent,
	CredenzaTitle,
	useCredenzaPhone,
} from "@renown/ui/components/credenza";
import {
	type ReactNode,
	type RefObject,
	useEffect,
	useId,
	useRef,
	useState,
} from "react";
import { createPortal } from "react-dom";

import { linkTarget } from "../../lib/site";
import { FactGlyph } from "../fact-glyph";
import { modeDocsUrl, modeHelpFacts } from "./mode-help-facts";
import { ModePlan } from "./mode-plan";
import { ModifierGlyph, modifierLook } from "./modifier-tag";
import { Coin } from "./shared";

import "../../styles/mode-help.css";
import "../../styles/mode-plan.css";

const EDGE = 12;
const GAP = 10;

/** Puts the card under the button (over it when there is no room below),
 * kept on screen. */
function place(button: HTMLElement, card: HTMLElement) {
	const from = button.getBoundingClientRect();
	const width = card.offsetWidth;
	const height = card.offsetHeight;
	const x = Math.max(
		EDGE,
		Math.min(from.left - 18, window.innerWidth - width - EDGE)
	);
	let y = from.bottom + GAP;
	if (
		y + height > window.innerHeight - EDGE &&
		from.top - GAP - height >= EDGE
	) {
		y = from.top - GAP - height;
	}
	y = Math.max(EDGE, Math.min(y, window.innerHeight - height - EDGE));
	card.style.setProperty("--mh-x", `${Math.round(x)}px`);
	card.style.setProperty("--mh-y", `${Math.round(y)}px`);
}

/** Keeps an open card beside its button while the page scrolls or resizes,
 * and tells the button whether its card is open. The card mounts only once
 * its host is known, so the effect runs again when the host arrives. */
function useFollow(
	button: RefObject<HTMLButtonElement | null>,
	card: RefObject<HTMLDivElement | null>,
	onOpen: (open: boolean) => void,
	host: Element | null
) {
	useEffect(() => {
		const sheet = card.current;
		if (!sheet) {
			return;
		}
		let frame = 0;
		const follow = () => {
			cancelAnimationFrame(frame);
			frame = requestAnimationFrame(() => {
				if (button.current && sheet.matches(":popover-open")) {
					place(button.current, sheet);
				}
			});
		};
		const toggle = (event: Event) => {
			const open = (event as ToggleEvent).newState === "open";
			onOpen(open);
			if (open) {
				if (button.current) {
					place(button.current, sheet);
				}
				window.addEventListener("resize", follow);
				window.addEventListener("scroll", follow, {
					capture: true,
					passive: true,
				});
			} else {
				window.removeEventListener("resize", follow);
				window.removeEventListener("scroll", follow, { capture: true });
			}
		};
		sheet.addEventListener("toggle", toggle);
		return () => {
			cancelAnimationFrame(frame);
			sheet.removeEventListener("toggle", toggle);
			window.removeEventListener("resize", follow);
			window.removeEventListener("scroll", follow, { capture: true });
		};
	}, [button, card, onOpen, host]);
}

interface ModeHelpProps {
	className?: string;
	/** The modifiers the playlist's window runs now. */
	modifiers: readonly string[];
	playlist: PlaylistDefinition;
}

/** The card's coloured strip: the playlist's coin, its name and Close. */
function CardHead({
	close,
	playlist,
	title,
}: {
	close: ReactNode;
	playlist: PlaylistDefinition;
	title: ReactNode;
}) {
	return (
		<header className="mh-card__head">
			<Coin glyph={playlist.id} />
			<div>
				<p className="mh-card__kicker">How it plays</p>
				{title}
			</div>
			{close}
		</header>
	);
}

/** The manual is part of the site: its rules open in this tab. */
function DocsLink({ playlist }: { playlist: PlaylistDefinition }) {
	const href = modeDocsUrl(playlist.id);
	return (
		<a className="mh-card__docs" href={href} {...linkTarget(href)}>
			Read the full rules
		</a>
	);
}

/** How the mode plays: its lines, facts, rules and the modifiers it rolls.
 * In the phone's drawer a modifier's description, a hover tip on a wide
 * screen, is written out under it, since a finger has no hover. */
function CardBody({
	drawer,
	modifiers,
	playlist,
}: {
	drawer: boolean;
	modifiers: readonly string[];
	playlist: PlaylistDefinition;
}) {
	const lines =
		playlist.versusStock.length > 0 ? playlist.versusStock : playlist.rules;
	const rollable = possibleModifiers([playlist.id]);
	return (
		<div className="mh-card__body">
			<p className="mh-card__tagline">{playlist.tagline}</p>
			<p className="mh-card__lede">{playlist.description}</p>
			<ModePlan compact mode={playlist.id} />
			<dl className="mh-facts">
				{modeHelpFacts(playlist, modifiers).map((fact) => (
					<div key={fact.label}>
						<FactGlyph name={fact.glyph} />
						<dt>{fact.label}</dt>
						<dd>{fact.value}</dd>
					</div>
				))}
			</dl>
			<h3 className="mh-card__sub">Not like stock MvM</h3>
			<ul className="mh-lines">
				{lines.map((line) => (
					<li key={line}>{line}</li>
				))}
			</ul>
			{rollable.length > 0 ? (
				<>
					<h3 className="mh-card__sub">Modifiers it can roll</h3>
					<ul className="mh-mods">
						{rollable.map(({ modifier, rolls }) => {
							const on = modifiers.includes(modifier.id);
							return (
								<li
									className={on ? "is-on" : ""}
									data-mod={modifierLook(modifier.id)}
									key={modifier.id}
									title={drawer ? undefined : modifier.description}
								>
									<b>
										<ModifierGlyph id={modifier.id} />
										{modifier.label}
									</b>
									<span>
										{on ? "On now" : (rolls[0]?.when ?? modifier.short)}
									</span>
									{drawer ? (
										<p className="mh-mods__about">{modifier.description}</p>
									) : null}
								</li>
							);
						})}
					</ul>
				</>
			) : null}
			{drawer ? null : <DocsLink playlist={playlist} />}
		</div>
	);
}

/** A phone: the "?" opens the card in the bottom drawer. */
function ModeHelpDrawer({
	className = "",
	modifiers,
	playlist,
}: ModeHelpProps) {
	const [open, setOpen] = useState(false);
	const label = `How ${playlist.label} works`;
	return (
		<>
			<button
				aria-expanded={open}
				aria-haspopup="dialog"
				aria-label={label}
				className={`mh-q ${className}`}
				data-testid={`mode-help-${playlist.id}`}
				onClick={() => setOpen(true)}
				title={label}
				type="button"
			>
				<span aria-hidden="true">?</span>
			</button>
			<Credenza onOpenChange={setOpen} open={open}>
				<CredenzaContent
					className={`mh-card mh-card--${playlist.accent}`}
					footer={
						<div className="mh-card__foot">
							<DocsLink playlist={playlist} />
						</div>
					}
					header={
						<CardHead
							close={
								<CredenzaClose className="mh-card__close">Close</CredenzaClose>
							}
							playlist={playlist}
							title={
								<CredenzaTitle className="mh-card__title">
									{playlist.label}
								</CredenzaTitle>
							}
						/>
					}
				>
					<CardBody drawer modifiers={modifiers} playlist={playlist} />
				</CredenzaContent>
			</Credenza>
		</>
	);
}

export function ModeHelp(props: ModeHelpProps) {
	return useCredenzaPhone() ? (
		<ModeHelpDrawer {...props} />
	) : (
		<ModeHelpPopover {...props} />
	);
}

/** A wide screen: the browser's own popover beside the "?". */
function ModeHelpPopover({
	className = "",
	modifiers,
	playlist,
}: ModeHelpProps) {
	const id = `mode-help-${useId().replace(/:/g, "")}`;
	const button = useRef<HTMLButtonElement>(null);
	const card = useRef<HTMLDivElement>(null);
	const [open, setOpen] = useState(false);
	const [host, setHost] = useState<Element | null>(null);
	useEffect(() => {
		setHost(button.current?.closest("dialog") ?? document.body);
	}, []);
	useFollow(button, card, setOpen, host);
	const label = `How ${playlist.label} works`;

	return (
		<>
			<button
				aria-controls={id}
				aria-expanded={open}
				aria-label={label}
				className={`mh-q ${className}`}
				data-testid={`mode-help-${playlist.id}`}
				popoverTarget={id}
				ref={button}
				title={label}
				type="button"
			>
				<span aria-hidden="true">?</span>
			</button>
			{host
				? createPortal(
						<div
							aria-label={label}
							className="mh-card"
							data-accent={playlist.accent}
							id={id}
							popover="auto"
							ref={card}
							role="dialog"
						>
							<CardHead
								close={
									<button
										className="mh-card__close"
										popoverTarget={id}
										popoverTargetAction="hide"
										type="button"
									>
										Close
									</button>
								}
								playlist={playlist}
								title={<h2 className="mh-card__title">{playlist.label}</h2>}
							/>
							<CardBody
								drawer={false}
								modifiers={modifiers}
								playlist={playlist}
							/>
						</div>,
						host
					)
				: null}
		</>
	);
}
