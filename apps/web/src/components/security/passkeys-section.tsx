"use client";

import { useState } from "react";

import { useTimeZone } from "@/lib/time-zone/store";
import { formatWhen } from "./format";
import {
	ActionError,
	ConfirmButton,
	SecuritySection,
	TextField,
} from "./security-parts";
import type { PasskeyRow, PasskeysProps } from "./types";
import { useAction } from "./use-action";

function PasskeyItem({
	onDelete,
	onRename,
	passkey,
}: {
	onDelete: PasskeysProps["onDelete"];
	onRename: PasskeysProps["onRename"];
	passkey: PasskeyRow;
}) {
	const zone = useTimeZone();
	const [renaming, setRenaming] = useState(false);
	const [name, setName] = useState(passkey.name);
	const { error, pending, run } = useAction();
	const synced = passkey.deviceType === "multiDevice";

	if (renaming) {
		return (
			<li className="rn-sec__row">
				<form
					className="rn-sec__form rn-sec__grow"
					onSubmit={async (event) => {
						event.preventDefault();
						const done = await run(async () => {
							await onRename(passkey.id, name.trim());
							return true;
						});
						if (done) {
							setRenaming(false);
						}
					}}
				>
					<TextField
						label="Passkey name"
						maxLength={60}
						name="passkey-name"
						onChange={setName}
						value={name}
					/>
					<ActionError message={error} />
					<div className="rn-sec__actions">
						<button
							className="rn-btn rn-btn--sm"
							disabled={pending || name.trim().length === 0}
							type="submit"
						>
							Save
						</button>
						<button
							className="rn-textlink"
							onClick={() => {
								setName(passkey.name);
								setRenaming(false);
							}}
							type="button"
						>
							Cancel
						</button>
					</div>
				</form>
			</li>
		);
	}

	return (
		<li className="rn-sec__row">
			<div className="rn-sec__grow">
				<b>{passkey.name}</b>
				<small>
					Added {formatWhen(passkey.createdAt, zone)}
					{synced ? ". Synced between your devices" : ". On this device only"}
				</small>
				<ActionError message={error} />
			</div>
			<div className="rn-sec__actions">
				<button
					className="rn-btn rn-btn--sm"
					disabled={pending}
					onClick={() => setRenaming(true)}
					type="button"
				>
					Rename
				</button>
				<ConfirmButton
					confirmLabel="Delete it"
					disabled={pending}
					onConfirm={() => run(() => onDelete(passkey.id))}
				>
					Delete
				</ConfirmButton>
			</div>
		</li>
	);
}

/** Passkeys: sign in with a fingerprint, face or device PIN. */
export function PasskeysSection(props: PasskeysProps) {
	const [name, setName] = useState("");
	const { error, pending, run } = useAction();
	return (
		<SecuritySection
			id="passkeys"
			lead="Sign in and confirm it's you with your fingerprint, face or device PIN. Nothing to type, nothing to steal."
			status={{
				label:
					props.passkeys.length > 0 ? `${props.passkeys.length} saved` : "None",
				on: props.passkeys.length > 0,
			}}
			title="Passkeys"
		>
			{props.passkeys.length > 0 ? (
				<ul className="rn-sec__list">
					{props.passkeys.map((passkey) => (
						<PasskeyItem
							key={passkey.id}
							onDelete={props.onDelete}
							onRename={props.onRename}
							passkey={passkey}
						/>
					))}
				</ul>
			) : null}
			{props.supported ? (
				<form
					className="rn-sec__form"
					onSubmit={async (event) => {
						event.preventDefault();
						const done = await run(async () => {
							await props.onAdd(name.trim());
							return true;
						});
						if (done) {
							setName("");
						}
					}}
				>
					<TextField
						label="Name for the new passkey"
						maxLength={60}
						name="new-passkey"
						onChange={setName}
						value={name}
					/>
					<ActionError message={error} />
					<div className="rn-sec__actions">
						<button
							className="rn-btn rn-btn--sm rn-btn--go"
							disabled={pending || name.trim().length === 0}
							type="submit"
						>
							{pending ? "Waiting for your device" : "Add a passkey"}
						</button>
					</div>
				</form>
			) : (
				<p className="rn-sec__note">
					This browser cannot make passkeys. Try a recent Chrome, Edge, Firefox
					or Safari.
				</p>
			)}
		</SecuritySection>
	);
}
