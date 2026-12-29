// Cosmetics from the API (the example-data server, tools/dev-mock-api.ts, in
// development). Every answer is read by the parse-*.ts files, so a malformed
// answer never reaches the screen and Engineering's final shape needs changes
// there only.
//
//   GET  /api/renown/cosmetics                   the catalog (catalog-store.ts)
//   GET  /api/renown/cosmetics/me                bars, owned, equipped
//   POST /api/renown/cosmetics/buy    { itemId }
//   PUT  /api/renown/cosmetics/equip  { kind, itemId | null } (my-cosmetics.ts)
//   PUT  /api/renown/cosmetics/weapon { itemId, worn }: an Australium weapon
//   PUT  /api/renown/cosmetics/weapon-sheen { weapon, itemId | null }: a sheen
//        on one weapon
//   GET  /api/renown/cosmetics/player/:steamId   another merc's equipped look
//   GET  /api/renown/cosmetics/players?ids=a,b   PROPOSAL: many looks at once,
//        answered as { players: { [steamId]: equipped } }. Until the API has
//        it (404), usePlayerLooks asks /player/:steamId for each merc instead
//        (player-looks.ts).
//
// The catalog, your own cosmetics and other mercs' looks are each kept once
// per page, so every card, row and locker on screen shares one answer and an
// equip in the locker shows on every card at once.
//
// Other mercs' looks are also kept in this browser between visits
// (looks-storage.ts). A card draws the kept look at once and asks the API
// again only when that look is older than LOOK_TTL_MS; when the API is down
// the kept look stays. The screens import every hook from here.

export { lookOf } from "./card-look";
export { useCosmeticCatalog, useTauntSources } from "./catalog-store";
export type { Answer } from "./cosmetics-answer";
export { useMyCosmetics } from "./my-cosmetics";
export { usePlayerLook, usePlayerLooks } from "./player-looks";
export { usePlayerPicture, usePlayerPictures } from "./player-pictures";
