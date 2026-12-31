"use client";

// What a creator made, as their page and their profile show it: the maps as
// stamps, the missions, and the Workshop items staff accepted.

import {
	type CreatorItem,
	type CreatorView,
	findWorkshopMap,
	findWorkshopMission,
	WORKSHOP_MISSIONS,
	type WorkshopMapDefinition,
	workshopItemUrl,
} from "@renown/game-data";

import { DIFFICULTY_LABELS, mapHeroImage } from "../playlist-data";
import { StampArt } from "../portal/collector-book-art";
import { RecordsLink } from "../portal/records-parts";
import { RosetteMark } from "../shell/rosette-mark";

import "../../styles/book/map-stamps.css";

/** "1 map", "3 maps". */
const count = (value: number, one: string) =>
	`${value} ${value === 1 ? one : `${one}s`}`;

/** "2 maps · 5 missions": only what there is. */
export function creatorCounts(made: {
	items: number;
	maps: number;
	missions: number;
}): string {
	return [
		made.maps > 0 ? count(made.maps, "map") : null,
		made.missions > 0 ? count(made.missions, "mission") : null,
		made.items > 0 ? count(made.items, "Workshop item") : null,
	]
		.filter(Boolean)
		.join(" · ");
}

/** A creator's Steam picture; the site's mark when Steam gave none. */
export function CreatorFace({
	image,
	size,
}: Readonly<{ image: string | null; size: number }>) {
	return image ? (
		// biome-ignore lint/performance/noImgElement: Steam pictures come from Steam's own host
		<img
			alt=""
			className="cr-face"
			height={size}
			loading="lazy"
			src={image}
			width={size}
		/>
	) : (
		<span
			aria-hidden="true"
			className="cr-face"
			style={{ height: size, width: size }}
		>
			<RosetteMark />
		</span>
	);
}

/** A map's stamp, every mission on it a hole. */
export function MapStamp({ map }: Readonly<{ map: WorkshopMapDefinition }>) {
	return (
		<StampArt
			stamp={{
				cleared: 0,
				community: true,
				image: map.image ?? mapHeroImage(map.id),
				maker: map.authors.length > 0 ? map.authors.join(", ") : null,
				mapLabel: map.label,
				missions: WORKSHOP_MISSIONS.filter(
					(mission) => mission.mapId === map.id
				).length,
			}}
		/>
	);
}

/** The maps a creator's answer names, the ones this build knows. */
export const mapsOf = (creator: Pick<CreatorView, "maps">) =>
	creator.maps.flatMap((id) => findWorkshopMap(id) ?? []);

export const missionsOf = (creator: Pick<CreatorView, "missions">) =>
	creator.missions.flatMap((popfile) => findWorkshopMission(popfile) ?? []);

export function CreatorMaps({
	maps,
	openMaps,
	steamId,
}: Readonly<{
	maps: readonly WorkshopMapDefinition[];
	/** Maps with a records page: one nobody has run yet has none. */
	openMaps: readonly string[];
	steamId: string;
}>) {
	return (
		<ul className="cr-maps" data-testid="creator-maps">
			{maps.map((map) => {
				const others = map.authors.filter(
					(_, index) => map.authorIds[index] !== steamId
				);
				return (
					<li key={map.id}>
						<MapStamp map={map} />
						<strong>{map.label}</strong>
						{others.length > 0 ? <span>with {others.join(", ")}</span> : null}
						<span className="cr-links">
							<a
								href={workshopItemUrl(map.workshopId)}
								rel="noopener noreferrer"
								target="_blank"
							>
								Workshop
							</a>
							{openMaps.includes(map.id) ? (
								<RecordsLink
									href={`/records/map/${encodeURIComponent(map.id)}`}
								>
									Records
								</RecordsLink>
							) : null}
						</span>
					</li>
				);
			})}
		</ul>
	);
}

export function CreatorMissions({
	missions,
}: Readonly<{ missions: ReturnType<typeof missionsOf> }>) {
	return (
		<ul className="cr-missions" data-testid="creator-missions">
			{missions.map((mission) => (
				<li key={mission.popfile}>
					<strong>{mission.name}</strong>
					<span>
						{[
							findWorkshopMap(mission.mapId)?.label ?? mission.mapId,
							count(mission.waves, "wave"),
							DIFFICULTY_LABELS[mission.difficulty] ?? mission.difficulty,
						].join(" · ")}
					</span>
				</li>
			))}
		</ul>
	);
}

/** One Workshop item's picture; an empty plate when it has none. */
export function ItemPicture({ image }: Readonly<{ image: string | null }>) {
	return image ? (
		// biome-ignore lint/performance/noImgElement: Workshop pictures come from Steam's own host
		<img
			alt=""
			className="cr-item__pic"
			decoding="async"
			height={72}
			loading="lazy"
			src={image}
			width={96}
		/>
	) : (
		<span aria-hidden="true" className="cr-item__pic">
			<RosetteMark />
		</span>
	);
}

export function CreatorItems({
	items,
}: Readonly<{ items: readonly CreatorItem[] }>) {
	return (
		<ul className="cr-items" data-testid="creator-items">
			{items.map((item) => (
				<li key={item.workshopId}>
					<a
						className="cr-item"
						href={workshopItemUrl(item.workshopId)}
						rel="noopener noreferrer"
						target="_blank"
					>
						<ItemPicture image={item.image} />
						<strong>{item.title}</strong>
					</a>
				</li>
			))}
		</ul>
	);
}
