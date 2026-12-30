"use client";

// The season as staff edit it. One store over every page of the Season area:
// it reads GET /api/renown/admin/config once the area opens, holds the edits
// while they move between Maps, Missions and the rest, and saves the whole
// configuration at once. The save bar (season-save-bar.tsx) and the red dots
// on the strip read what changed from here. Nothing seeds a default: a page
// shows its form only after the read answered. A save goes over the version
// that was read; when somebody else saved since, the API refuses it and the
// edits stay here. A save without an answer is read again before the bar says
// how it went (lost-answer.ts). Leaving Season with nothing to save drops the copy, so the
// next visit reads again.

import type { RenownAdminConfig, StaffMe } from "@renown/game-data";
import { usePathname, useRouter } from "next/navigation";
import {
	createContext,
	type Dispatch,
	type ReactNode,
	type SetStateAction,
	useCallback,
	useContext,
	useEffect,
	useMemo,
	useState,
} from "react";

import { steppedFetch } from "@/lib/second-step";

import { adminUrl } from "./admin-api";
import { type SaveAnswer, saveForSure } from "./lost-answer";
import {
	changeCount,
	type EditorDrafts,
	type EditorKey,
	laterDrafts,
	NO_CHANGES,
	type SeasonChanges,
	savedPayload,
	saveLanded,
	seasonChanges,
	type VersionedConfig,
	withDrafts,
	withLaterEdits,
} from "./season-changes";
import { SeasonLeaveSheet } from "./season-leave-sheet";

const CONFIG_PATH = "/api/renown/admin/config";
const SEASON = "/admin/season";
/** How long the bar says "Saved" before it goes. */
const SAVED_MS = 4000;

export interface SeasonStore {
	changes: SeasonChanges;
	/** The configuration with the edits in it; null until the read answered. */
	config: RenownAdminConfig | null;
	count: number;
	discard: () => void;
	drafts: EditorDrafts;
	failed: boolean;
	/** Goes to an address; asks first when it leaves Season with changes. */
	leave: (href: string) => void;
	/** What the bar says instead of the count: saved, or why it was not. */
	notice: { saved: boolean; text: string } | null;
	retry: () => void;
	save: () => void;
	saving: boolean;
	setConfig: Dispatch<SetStateAction<RenownAdminConfig>>;
	setDraft: (key: EditorKey, text: string) => void;
}

const nothing = () => undefined;

const EMPTY: SeasonStore = {
	changes: NO_CHANGES,
	config: null,
	count: 0,
	discard: nothing,
	drafts: {},
	failed: false,
	leave: nothing,
	notice: null,
	retry: nothing,
	save: nothing,
	saving: false,
	setConfig: nothing,
	setDraft: nothing,
};

const SeasonContext = createContext<SeasonStore>(EMPTY);

export function useSeason(): SeasonStore {
	return useContext(SeasonContext);
}

function inSeason(path: string): boolean {
	return path === SEASON || path.startsWith(`${SEASON}/`);
}

function isConfig(value: unknown): value is VersionedConfig {
	const config = value as Partial<RenownAdminConfig> | null;
	return (
		typeof config === "object" &&
		config !== null &&
		Array.isArray(config.enabledMapIds) &&
		Array.isArray(config.enabledMissionIds) &&
		typeof config.operation === "object"
	);
}

async function readConfig(
	signal?: AbortSignal
): Promise<VersionedConfig | null> {
	try {
		const response = await fetch(adminUrl(CONFIG_PATH), {
			cache: "no-store",
			credentials: "include",
			signal,
		});
		const body: unknown = response.ok ? await response.json() : null;
		return isConfig(body) ? body : null;
	} catch {
		return null;
	}
}

function writeConfig(
	config: VersionedConfig
): Promise<SaveAnswer<VersionedConfig>> {
	return saveForSure({
		landed: (now) => saveLanded(config, now),
		parse: (body) => (isConfig(body) ? body : null),
		read: () => readConfig(),
		refused: "The server refused the save.",
		send: () =>
			steppedFetch(adminUrl(CONFIG_PATH), {
				body: JSON.stringify(config),
				credentials: "include",
				headers: { "Content-Type": "application/json" },
				method: "POST",
			}),
	});
}

/** The link a plain left click would follow out of Season, or null. */
function wayOut(event: MouseEvent): string | null {
	if (
		event.defaultPrevented ||
		event.button !== 0 ||
		event.metaKey ||
		event.ctrlKey ||
		event.shiftKey ||
		event.altKey ||
		!(event.target instanceof Element)
	) {
		return null;
	}
	const link = event.target.closest<HTMLAnchorElement>("a[href]");
	if (
		!link ||
		link.target === "_blank" ||
		link.hasAttribute("download") ||
		link.origin !== window.location.origin ||
		inSeason(link.pathname)
	) {
		return null;
	}
	return `${link.pathname}${link.search}${link.hash}`;
}

export function SeasonProvider({
	children,
	me,
}: Readonly<{ children: ReactNode; me: StaffMe }>) {
	const router = useRouter();
	const here = inSeason(usePathname());
	const open = here && me.areas.includes("season");
	const [saved, setSaved] = useState<VersionedConfig | null>(null);
	const [edited, setEdited] = useState<VersionedConfig | null>(null);
	const [drafts, setDrafts] = useState<EditorDrafts>({});
	// Somebody else saved since this copy was read.
	const [stale, setStale] = useState(false);
	const [failed, setFailed] = useState(false);
	const [attempt, setAttempt] = useState(0);
	const [saving, setSaving] = useState(false);
	const [notice, setNotice] = useState<SeasonStore["notice"]>(null);
	// The address a link wanted to leave Season for, while the sheet asks.
	const [exit, setExit] = useState<string | null>(null);
	const loaded = saved !== null;

	// biome-ignore lint/correctness/useExhaustiveDependencies: attempt reads again
	useEffect(() => {
		if (!open || loaded) {
			return;
		}
		const controller = new AbortController();
		setFailed(false);
		readConfig(controller.signal).then((config) => {
			if (controller.signal.aborted) {
				return;
			}
			if (config) {
				setSaved(config);
				setEdited(config);
			} else {
				setFailed(true);
			}
		});
		return () => controller.abort();
	}, [attempt, loaded, open]);

	const changes = useMemo(
		() => (saved && edited ? seasonChanges(saved, edited, drafts) : NO_CHANGES),
		[drafts, edited, saved]
	);
	const count = changeCount(changes);
	const dirty = count > 0;

	const forget = useCallback(() => {
		setSaved(null);
		setEdited(null);
		setDrafts({});
		setStale(false);
	}, []);
	const done = !(here || dirty || saving);
	useEffect(() => {
		if (done) {
			forget();
		}
	}, [done, forget]);

	// "Saved" goes by itself; a refusal stays until the next edit or save.
	useEffect(() => {
		if (!notice?.saved) {
			return;
		}
		const timer = setTimeout(() => setNotice(null), SAVED_MS);
		return () => clearTimeout(timer);
	}, [notice]);

	const setConfig = useCallback<Dispatch<SetStateAction<RenownAdminConfig>>>(
		(next) => {
			setNotice(null);
			setEdited((current) =>
				current === null
					? null
					: typeof next === "function"
						? next(current)
						: next
			);
		},
		[]
	);
	const setDraft = useCallback((key: EditorKey, text: string) => {
		setNotice(null);
		setDrafts((current) => ({ ...current, [key]: text }));
	}, []);
	const discard = useCallback(() => {
		setNotice(null);
		if (stale) {
			// Back to what is saved now, not to the old copy.
			forget();
			return;
		}
		setDrafts({});
		setEdited(saved);
	}, [forget, saved, stale]);

	const save = async () => {
		if (!(saved && edited) || saving) {
			return;
		}
		const next = withDrafts(edited, drafts);
		if ("problem" in next) {
			setNotice({ saved: false, text: next.problem });
			return;
		}
		setSaving(true);
		const answer = await writeConfig(savedPayload(saved, next.config));
		setSaving(false);
		if ("problem" in answer) {
			// Refused as old, or a read after a lost answer shows a newer version.
			const older =
				answer.status === 409 ||
				(answer.now !== null && answer.now.version !== saved.version);
			setStale((was) => was || older);
			setNotice({ saved: false, text: answer.problem });
			return;
		}
		const now = { ...saved, ...answer.data };
		setSaved(now);
		setEdited((current) =>
			// The same as before the save: only texts changed, or all was discarded.
			current === null || current === saved
				? now
				: withLaterEdits(edited, current, now)
		);
		setDrafts((current) => laterDrafts(drafts, current));
		setNotice({
			saved: true,
			text: "Saved. Playlists and contracts use this now.",
		});
	};

	// A link out of Season asks first while something is not saved. On the
	// window and in the capture phase, so it comes before any link's own click.
	const guarded = here && dirty;
	useEffect(() => {
		if (!guarded) {
			return;
		}
		const onClick = (event: MouseEvent) => {
			const href = wayOut(event);
			if (href) {
				event.preventDefault();
				event.stopPropagation();
				setExit(href);
			}
		};
		window.addEventListener("click", onClick, true);
		return () => window.removeEventListener("click", onClick, true);
	}, [guarded]);

	// Closing or reloading the page: the browser asks in its own words. Off
	// Season too, where Back leads with the edits still kept here.
	useEffect(() => {
		if (!dirty) {
			return;
		}
		const onUnload = (event: BeforeUnloadEvent) => event.preventDefault();
		window.addEventListener("beforeunload", onUnload);
		return () => window.removeEventListener("beforeunload", onUnload);
	}, [dirty]);

	const go = (href: string) => router.push(href as "/");
	const store: SeasonStore = {
		changes,
		config: edited,
		count,
		discard,
		drafts,
		failed,
		leave: (href) => {
			if (guarded && !inSeason(href)) {
				setExit(href);
			} else {
				go(href);
			}
		},
		notice,
		retry: () => setAttempt((value) => value + 1),
		save: () => void save(),
		saving,
		setConfig,
		setDraft,
	};
	return (
		<SeasonContext.Provider value={store}>
			{children}
			{exit ? (
				<SeasonLeaveSheet
					onLeave={() => {
						discard();
						setExit(null);
						go(exit);
					}}
					onStay={() => setExit(null)}
				/>
			) : null}
		</SeasonContext.Provider>
	);
}
