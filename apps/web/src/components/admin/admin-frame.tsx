"use client";

// The admin portal inside the game's own frame (renown-portal.tsx): the top
// bar with no tab lit, the page scrolling between it and the news line, the
// chat and the system menu, the same as on every other screen. Escape opens
// the menu. What the frame reads comes from the same hooks the game's
// screens use, so the purse, the pass level and the wire say the same.

import { useRouter } from "next/navigation";
import {
	type ReactNode,
	useCallback,
	useEffect,
	useRef,
	useState,
} from "react";

import { authClient } from "@/lib/auth-client";
import { dropPush } from "@/lib/push/push-client";
import { useTimeZone } from "@/lib/time-zone/store";
import { useSession } from "@/lib/use-session";

import { ChatDock } from "../chat/chat-dock";
import { useEnlistment } from "../enlistment";
import { type SavedPlayer, useOnline } from "../offline";
import { useClock, useHydrated, usePlaylists } from "../playlist-data";
import { TAB_ROUTES } from "../portal/portal-routes";
import { publishSeasonTheme } from "../season-theme";
import { SystemMenu } from "../shell/lazy-overlays";
import { NewsWire, portalWireLines, tfBirthdayOn } from "../shell/news-wire";
import { PortalMast } from "../shell/portal-mast";
import { SystemMenuButton } from "../shell/system-menu-button";
import { useEscapeMenu } from "../shell/use-menu-keys";
import { usePortalData } from "../use-portal-data";

export function AdminFrame({
	children,
	onLeave,
}: Readonly<{
	children: ReactNode;
	/** Opens an address of the game; asks first while edits are not saved. */
	onLeave: (href: string) => void;
}>) {
	const zone = useTimeZone();
	const router = useRouter();
	const {
		data: session,
		isPending: authPending,
		refetch: refetchSession,
	} = useSession();
	const networkUp = useOnline();
	const sessionUser: SavedPlayer | null = session?.user
		? {
				id: session.user.id,
				image: session.user.image ?? null,
				name: session.user.name,
			}
		: null;
	const data = usePortalData({
		authPending,
		networkUp,
		refetchSession,
		user: sessionUser,
	});
	const { dataAt, online, saved, snapshot } = data;
	const player = sessionUser ?? (online ? null : (saved?.player ?? null));
	const userId = sessionUser?.id ?? null;
	const hydrated = useHydrated();
	const now = useClock();
	const playlists = usePlaylists(snapshot, now);
	const gate = useEnlistment(userId, !authPending && online);
	const [menuOpen, setMenuOpen] = useState(false);
	const seasonThemeId = snapshot.seasonalTheme?.id;
	useEffect(() => {
		publishSeasonTheme(seasonThemeId);
	}, [seasonThemeId]);
	useEscapeMenu(useCallback(() => setMenuOpen(true), []));

	const signOut = async () => {
		await dropPush();
		authClient.signOut({
			fetchOptions: {
				onSuccess: () => {
					data.forgetOnDevice(player?.id ?? null);
					router.replace("/");
				},
			},
		});
	};

	return (
		<main className="rn-app rn-frame rn-staff" data-screen="admin">
			<PortalMast
				authPending={authPending}
				dataAt={dataAt}
				online={online}
				onOpenHome={() => onLeave("/")}
				onOpenTab={(tab) => onLeave(TAB_ROUTES[tab])}
				player={player}
				snapshot={snapshot}
				tab={null}
				tabCounts={{
					authenticated: player !== null,
					live: false,
					openContracts:
						player === null
							? 0
							: snapshot.seasonContracts.filter(
									(contract) => contract.progress < contract.goal
								).length,
					passLevel: player ? snapshot.progression.seasonPassLevel : null,
					tradesWaiting: 0,
				}}
			/>
			<SystemMenuButton onOpen={() => setMenuOpen(true)} />
			{children}
			<NewsWire
				hydrated={hydrated}
				lines={portalWireLines({
					birthday: tfBirthdayOn(now, hydrated),
					dataAt,
					gate,
					online,
					playlists,
					snapshot,
					zone,
				})}
			/>
			<ChatDock enabled={hydrated && online} party={null} userId={userId} />
			{menuOpen ? (
				<SystemMenu
					onClose={() => setMenuOpen(false)}
					onSignOut={player && online ? signOut : null}
					seasonTheme={seasonThemeId}
				/>
			) : null}
		</main>
	);
}

/** Takes the screen to its top when a page opens; on Back and Forward the
 *  browser's place is kept (@renown/ui use-back, from providers.tsx). */
export function useTopOnOpen(pathname: string) {
	const scroller = useRef<HTMLDivElement>(null);
	const back = useRef(false);
	const shown = useRef(pathname);
	useEffect(() => {
		const onPop = () => {
			back.current = true;
		};
		window.addEventListener("popstate", onPop);
		return () => window.removeEventListener("popstate", onPop);
	}, []);
	useEffect(() => {
		if (shown.current === pathname) {
			return;
		}
		shown.current = pathname;
		if (!back.current) {
			scroller.current?.scrollTo({ top: 0 });
		}
		back.current = false;
	}, [pathname]);
	return scroller;
}
