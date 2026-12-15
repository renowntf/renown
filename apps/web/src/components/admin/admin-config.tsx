"use client";

// The season configuration the Season and content pages edit. Each page
// reads GET /api/renown/admin/config, edits its own part and saves the whole
// configuration back; the API checks the admin role on both calls. Nothing
// here seeds a default: a page shows its form only after the read answered.

import type { RenownAdminConfig } from "@renown/game-data";
import {
	type Dispatch,
	type FormEvent,
	type ReactNode,
	type SetStateAction,
	useCallback,
	useEffect,
	useState,
} from "react";

import { adminUrl } from "./admin-api";

const CONFIG_PATH = "/api/renown/admin/config";

export interface AdminConfigState {
	config: RenownAdminConfig | null;
	/** Why the read failed; null while it loads or once it answered. */
	failure: string | null;
	message: string;
	retry: () => void;
	save: (next: RenownAdminConfig) => Promise<RenownAdminConfig | null>;
	saving: boolean;
	/** Puts a line in the save bar. */
	say: (message: string) => void;
	setConfig: Dispatch<SetStateAction<RenownAdminConfig>>;
}

function isConfig(value: unknown): value is RenownAdminConfig {
	const config = value as Partial<RenownAdminConfig> | null;
	return (
		typeof config === "object" &&
		config !== null &&
		Array.isArray(config.enabledMapIds) &&
		Array.isArray(config.enabledMissionIds) &&
		typeof config.operation === "object"
	);
}

export function useAdminConfig(): AdminConfigState {
	const [config, setLoaded] = useState<RenownAdminConfig | null>(null);
	const [failure, setFailure] = useState<string | null>(null);
	const [message, setMessage] = useState("Nothing changed yet.");
	const [saving, setSaving] = useState(false);
	const [attempt, setAttempt] = useState(0);

	useEffect(() => {
		const controller = new AbortController();
		setFailure(null);
		fetch(adminUrl(CONFIG_PATH), {
			cache: "no-store",
			credentials: "include",
			signal: controller.signal,
		})
			.then(async (response) => {
				const body = response.ok ? await response.json() : null;
				if (isConfig(body)) {
					setLoaded(body);
				} else {
					setFailure(`The API answered ${response.status}`);
				}
			})
			.catch(() => {
				if (!controller.signal.aborted) {
					setFailure("Could not reach the API");
				}
			});
		return () => controller.abort();
	}, [attempt]);

	const setConfig = useCallback<Dispatch<SetStateAction<RenownAdminConfig>>>(
		(next) =>
			setLoaded((current) =>
				current === null
					? null
					: typeof next === "function"
						? next(current)
						: next
			),
		[]
	);

	const save = useCallback(async (next: RenownAdminConfig) => {
		setSaving(true);
		try {
			const response = await fetch(adminUrl(CONFIG_PATH), {
				body: JSON.stringify(next),
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				method: "POST",
			});
			const body = await response.json().catch(() => null);
			if (!(response.ok && isConfig(body))) {
				const error = (body as { error?: unknown } | null)?.error;
				setMessage(
					typeof error === "string" ? error : "The server refused the save."
				);
				return null;
			}
			setLoaded(body);
			setMessage("Saved. Playlists and contracts use it now.");
			return body;
		} catch {
			setMessage("Could not reach the API. Nothing was saved.");
			return null;
		} finally {
			setSaving(false);
		}
	}, []);

	return {
		config,
		failure,
		message,
		retry: () => setAttempt((count) => count + 1),
		save,
		saving,
		say: setMessage,
		setConfig,
	};
}

/** Before the configuration answered: nothing while it loads, the reason
 *  and a retry when the read failed. */
export function ConfigWait({ admin }: Readonly<{ admin: AdminConfigState }>) {
	if (!admin.failure) {
		return null;
	}
	return (
		<section className="rn-panel admin-section rn-staff__failed">
			<p role="alert">
				The season configuration did not load: {admin.failure}.
			</p>
			<button className="rn-btn rn-btn--sm" onClick={admin.retry} type="button">
				Try again
			</button>
		</section>
	);
}

/** A form over the whole configuration, with the sticky save bar. */
export function ConfigForm({
	admin,
	children,
	onSubmit,
}: Readonly<{
	admin: AdminConfigState;
	children: ReactNode;
	/** Builds what to save; null keeps the form as it is (a bad editor). */
	onSubmit?: (config: RenownAdminConfig) => RenownAdminConfig | null;
}>) {
	const { config } = admin;
	if (!config) {
		return <ConfigWait admin={admin} />;
	}
	const submit = (event: FormEvent<HTMLFormElement>) => {
		event.preventDefault();
		const next = onSubmit ? onSubmit(config) : config;
		if (next) {
			void admin.save(next);
		}
	};
	return (
		<form className="rn-admin__config" onSubmit={submit}>
			{children}
			<div className="rn-admin__save">
				<p aria-live="polite" role="status">
					{admin.message}
				</p>
				<button
					className="rn-btn rn-btn--go"
					disabled={admin.saving}
					type="submit"
				>
					{admin.saving ? "Saving" : "Save"}
				</button>
			</div>
		</form>
	);
}
