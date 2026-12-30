// The private server page as the API's answer makes it: the host's own
// server, the servers others let this merc on, or a plain line when there is
// neither. Nothing here offers the Pass: it is not on sale yet.

import type {
	PrivateServerAnswer,
	PrivateServerInvite,
	PrivateServerView,
} from "@renown/game-data";

import { zoneDay } from "@/lib/time-zone/format";

import { GameLink } from "../game-link";
import { PersonRow } from "./person-row";
import { personName, serverWords } from "./private-server-words";

export interface HostActions {
	busy: boolean;
	onAdd: () => void;
	onClose: () => void;
	onCopy: () => void;
	onOpen: () => void;
	onRemove: (steamId: string) => void;
}

/** Joins the game server through Steam. */
function JoinLink({
	address,
	name,
}: Readonly<{ address: string; name: string }>) {
	return (
		<GameLink
			address={address}
			className="rn-btn rn-btn--go"
			label={`Join ${name}`}
			testId="private-join"
		>
			Join
		</GameLink>
	);
}

function OpenServer({ actions }: Readonly<{ actions: HostActions }>) {
	return (
		<>
			<p>
				Take an empty Renown server for yourself and pick who may join it. When
				you close it, it goes back to the public servers.
			</p>
			<button
				className="rn-btn rn-btn--go"
				data-testid="private-open"
				disabled={actions.busy}
				onClick={actions.onOpen}
				type="button"
			>
				{actions.busy ? "Opening" : "Open a private server"}
			</button>
		</>
	);
}

function OwnServer({
	actions,
	server,
}: Readonly<{ actions: HostActions; server: PrivateServerView }>) {
	const { busy, onAdd, onClose, onCopy, onRemove } = actions;
	return (
		<div className="rn-private" data-testid="private-own">
			<h2>{server.label}</h2>
			<p role="status">{serverWords(server)}</p>
			{server.ready ? (
				<p className="rn-form__fact">
					<span>Players on it</span>
					<b>
						{server.maxPlayers > 0
							? `${server.players} of ${server.maxPlayers}`
							: server.players}
					</b>
				</p>
			) : null}
			{server.connectAddress ? (
				<JoinLink address={server.connectAddress} name={server.label} />
			) : null}

			<h2>Who may join</h2>
			<ul className="pt-friend-list" data-testid="private-list">
				{server.allow.map((person, index) => {
					const name = personName(person);
					return (
						<PersonRow
							image={person.image}
							key={person.steamId}
							name={name}
							note={index === 0 ? "You" : undefined}
						>
							{index === 0 || server.closing ? null : (
								<button
									aria-label={`Remove ${name}`}
									className="rn-btn rn-btn--sm"
									disabled={busy}
									onClick={() => onRemove(person.steamId)}
									type="button"
								>
									Remove
								</button>
							)}
						</PersonRow>
					);
				})}
			</ul>
			{server.closing ? null : (
				<>
					<p>
						A change reaches the server in half a minute. A merc you remove who
						is on it already stays until they leave.
					</p>
					<div className="rn-private__buttons">
						<button
							className="rn-btn rn-btn--blu"
							disabled={busy}
							onClick={onAdd}
							type="button"
						>
							Add mercs
						</button>
						<button className="rn-btn" onClick={onCopy} type="button">
							Copy link for them
						</button>
						<button
							className="rn-btn rn-btn--red"
							data-testid="private-close"
							disabled={busy}
							onClick={onClose}
							type="button"
						>
							Close server
						</button>
					</div>
				</>
			)}
		</div>
	);
}

function Invites({
	invited,
}: Readonly<{ invited: readonly PrivateServerInvite[] }>) {
	return (
		<ul className="pt-friend-list" data-testid="private-invites">
			{invited.map(({ connectAddress, host, label, ready }) => {
				const name = personName(host);
				return (
					<PersonRow
						image={host.image}
						key={host.steamId}
						name={name}
						note={ready ? label : "Getting ready"}
					>
						{connectAddress ? (
							<JoinLink address={connectAddress} name={`${name}, ${label}`} />
						) : null}
					</PersonRow>
				);
			})}
		</ul>
	);
}

export function PrivateServerBody({
	actions,
	answer: { invited, pass, server },
	zone,
}: Readonly<{
	actions: HostActions;
	answer: PrivateServerAnswer;
	zone: string;
}>) {
	return (
		<>
			{pass ? (
				<p className="rn-form__fact">
					<span>Renown Pass until</span>
					<b>{zoneDay(pass.until, zone)}</b>
				</p>
			) : null}
			{server ? <OwnServer actions={actions} server={server} /> : null}
			{pass && !server ? <OpenServer actions={actions} /> : null}
			{invited.length > 0 ? (
				<div className="rn-private">
					<h2>You may join</h2>
					<Invites invited={invited} />
				</div>
			) : null}
			{pass || server || invited.length > 0 ? null : (
				<p data-testid="private-none">
					Nobody has let you on a private server yet. When a merc does, it shows
					here.
				</p>
			)}
		</>
	);
}
