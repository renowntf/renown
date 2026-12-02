#if defined _RENOWN_UI_INCLUDED
    #endinput
#endif
#define _RENOWN_UI_INCLUDED

#define RENOWN_TOKEN_KIND_CLASS 0
#define RENOWN_TOKEN_KIND_WEAPON 1

char g_CommandClassNames[9][] = { "scout", "soldier", "pyro", "demoman", "heavy", "engineer", "medic", "sniper", "spy" };
char g_CommandSlotNames[3][] = { "primary", "secondary", "melee" };
char g_CommandTokenTiers[RENOWN_TOKEN_TIER_COUNT][] = { "freelance", "mercenary", "commando", "elite" };
int g_CommandCraftCounts[RENOWN_TOKEN_TIER_COUNT] = { 0, 20, 10, 5 };

enum RenownCraftResult
{
    Craft_Ok,
    Craft_InvalidTier,
    Craft_InvalidIdentity,
    Craft_Insufficient,
};

void RegisterRenownCommands()
{
    RegConsoleCmd("sm_renown", CommandRenownMenu, "Open the Renown menu");
    RegConsoleCmd("sm_renown_portal", CommandRenownPortal, "Open the Renown web portal in the MOTD");
    RegConsoleCmd("sm_renown_stats", CommandRenownStats, "Show server-side Renown statistics");
    RegConsoleCmd("sm_renown_craft", CommandCraftToken, "Craft a tiered class or weapon token");
    RegConsoleCmd("sm_renown_upgrade", CommandUpgradeWeapon, "Slot a permanent class or weapon token");
    RegConsoleCmd("sm_renown_spell", CommandEquipSpell, "Equip exactly one owned Halloween spell type");
    RegConsoleCmd("sm_renown_spellshop", CommandSpellShop, "Show earned Spell Shards and free weapon imprints");
    RegConsoleCmd("sm_renown_buy_spell", CommandBuySpell, "Buy a free spell imprint with Spell Shards");
    RegAdminCmd("sm_renown_mode", CommandSetMode, ADMFLAG_GENERIC, "Set Renown mode: mission, expedition, or aot");
    RegAdminCmd("sm_renown_start", CommandStartRun, ADMFLAG_GENERIC, "Start a Renown run");
    RegAdminCmd("sm_renown_sync", CommandSync, ADMFLAG_GENERIC, "Flush SQLite and sync connected players");
    RegAdminCmd("sm_renown_contracts_reload", CommandReloadContracts, ADMFLAG_CONFIG, "Reload contracts from the server-side store");
    RegisterRenownNavCommands();
    RegisterRenownPlaylistCommands();
}

public Action CommandRenownMenu(int client, int args)
{
    if (client == 0)
    {
        RenownReply(client, "The Renown menu only opens in game.");
        return Plugin_Handled;
    }
    if (!IsRenownPlayer(client))
    {
        RenownReply(client, "Pick a team first, then type !renown again.");
        return Plugin_Handled;
    }
    ShowRenownMainMenu(client);
    return Plugin_Handled;
}

public Action CommandRenownMenu(int client, int args)
{
    if (client == 0)
    {
        RenownReply(client, "The Renown menu only opens in game.");
        return Plugin_Handled;
    }
    if (!IsRenownPlayer(client))
    {
        RenownReply(client, "Pick a team first, then type !renown again.");
        return Plugin_Handled;
    }
    ShowRenownMainMenu(client);
    return Plugin_Handled;
}

public Action CommandRenownPortal(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    OpenRenownPortal(client);
    return Plugin_Handled;
}

// The MOTD flow that sm_renown used to run, plus a chat line for players who
// have the HTML MOTD turned off and would otherwise see nothing happen.
void OpenRenownPortal(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    char publicUrl[256];
    GetConVarString(g_CvarPublicMotdUrl, publicUrl, sizeof(publicUrl));
#if defined _ripext_included_
    RequestMotdTicket(client);
#else
    ShowRenownMotd(client, publicUrl);
#endif
    if (publicUrl[0] != '\0')
    {
        RenownChat(client, "Opening the portal. If nothing shows up, your HTML MOTD is off. Open {value}%s{reset} in a browser.", publicUrl);
    }
}

public Action CommandEquipSpell(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    if (args < 1)
    {
        PrintRenownSpellSlot(client);
        RenownReply(client, "Usage: sm_renown_spell <fireball|bats|healing_aura|meteor_shower|teleport|invisibility|plague|skeleton_horde>. Or pick one in !renown > Spells.");
        return Plugin_Handled;
    }
    char value[32];
    GetCmdArg(1, value, sizeof(value));
    if (!EquipRenownSpell(client, value)) RenownReply(client, "{error}You do not own that spell, or there is no spell by that name.");
    return Plugin_Handled;
}

void FormatRenownPlayTime(int seconds, char[] buffer, int maxlen)
{
    if (seconds < 0) seconds = 0;
    FormatEx(buffer, maxlen, "%dh %02dm", seconds / 3600, (seconds / 60) % 60);
}

public Action CommandRenownStats(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    EnsureWeeklyBoostPeriod(client);
    char played[32];
    FormatRenownPlayTime(g_Stats[client][Stat_TimePlayedSeconds], played, sizeof(played));
    RenownChat(client, "Career level {value}%d{reset} (%d XP). Season level {value}%d{reset} (%d XP). Support %d XP.", GetCareerLevel(client), GetCookieInt(client, g_CookieCareerXp), GetSeasonLevel(client), GetCookieInt(client, g_CookieSeasonXp), GetCookieInt(client, g_CookieTeamSupportXp));
    RenownChat(client, "Kills {value}%d{reset}, deaths %d, damage {value}%d{reset}, healing {value}%d{reset}, credits {value}%d{reset}, waves %d.", g_Stats[client][Stat_Kills], g_Stats[client][Stat_Deaths], g_Stats[client][Stat_Damage], g_Stats[client][Stat_Healing], g_Stats[client][Stat_CreditsCollected], g_Stats[client][Stat_WavesCleared]);
    RenownChat(client, "Played %s. Best wave {value}%d{reset}. Missions %d. Ducks %d. 2x bank %d of %d used.", played, g_Stats[client][Stat_BestWave], g_Stats[client][Stat_MissionsCompleted], g_Stats[client][Stat_DucksEarned], g_WeeklyBoostConsumed[client], RENOWN_WEEKLY_BOOST_CAP);
    RenownChat(client, "Extractions {value}%d{reset}. Banked {value}%d XP{reset}, best haul %d XP.", g_Stats[client][Stat_Extractions], g_Stats[client][Stat_HaulBanked], g_Stats[client][Stat_BestHaul]);
    RenownChat(client, "Tokens {value}%d{reset}. Spell Shards {value}%d{reset}. Type !renown for the full menu.", CountPlayerTokens(client), GetRenownSpellShards(client));
    return Plugin_Handled;
}

public Action CommandSpellShop(int client, int args)
{
    if (!IsRenownPlayer(client))
    {
        return Plugin_Handled;
    }
    RenownChat(client, "Free armory. You have {value}%d{reset} Spell Shards. Buy imprints in !renown > Free armory.", GetRenownSpellShards(client));
    RenownChat(client, "Console: sm_renown_buy_spell <spell-fireball|spell-bats|spell-healing-aura|spell-meteor-shower|spell-teleport|spell-invisibility|spell-plague|spell-skeleton-horde|golden-finish> <primary|secondary|melee>");
    return Plugin_Handled;
}

public Action CommandBuySpell(int client, int args)
{
    if (!IsRenownPlayer(client) || args < 2)
    {
        RenownReply(client, "Usage: sm_renown_buy_spell <item> <primary|secondary|melee>. Or buy in !renown > Free armory.");
        return Plugin_Handled;
    }
    char itemName[40], slotName[16];
    GetCmdArg(1, itemName, sizeof(itemName));
    GetCmdArg(2, slotName, sizeof(slotName));
    int item = FindRenownShopItem(itemName);
    int slot = FindSlotIndex(slotName);
    RenownShopPurchaseResult result = PurchaseRenownSpellImprint(client, item, slot);
    SendRenownPurchaseResult(client, true, result, item, slot);
    return Plugin_Handled;
}

// One place for the purchase messages, so the command and the menu say the
// same thing.
void SendRenownPurchaseResult(int client, bool asReply, RenownShopPurchaseResult result, int item, int slot)
{
    if (result == ShopPurchase_Ok)
    {
        RenownSay(client, asReply, "{value}%s{reset} is on your %s now.", g_RenownShopLabels[item], g_RenownShopSlotNames[slot]);
        RenownPlayClientSound(client, RENOWN_SOUND_CURRENCY);
    }
    else if (result == ShopPurchase_Owned)
    {
        RenownSay(client, asReply, "{error}You already own that imprint.");
    }
    else if (result == ShopPurchase_Insufficient)
    {
        RenownSay(client, asReply, "{error}That costs %d Spell Shards. You have %d.", g_RenownShopCosts[item], GetRenownSpellShards(client));
    }
    else
    {
        RenownSay(client, asReply, "{error}Unknown item or slot. Golden finish only goes on melee.");
    }
}

Cookie GetRenownTokenCookie(int kind, int identity, int tier)
{
    if (tier < 0 || tier >= RENOWN_TOKEN_TIER_COUNT)
    {
        return null;
    }
    if (kind == RENOWN_TOKEN_KIND_CLASS && identity >= 0 && identity < 9)
    {
        return g_CookieClassTokens[identity][tier];
    }
    if (kind == RENOWN_TOKEN_KIND_WEAPON && identity >= 0 && identity < 3)
    {
        return g_CookieWeaponTokens[identity][tier];
    }
    return null;
}

int GetRenownTokenCount(int client, int kind, int identity, int tier)
{
    Cookie cookie = GetRenownTokenCookie(kind, identity, tier);
    if (cookie == null || !IsRenownPlayer(client))
    {
        return 0;
    }
    return GetCookieInt(client, cookie);
}

// The crafting rules live here only. sm_renown_craft and the Tokens menu both
// call this, and it re-reads the balance every time.
RenownCraftResult CraftRenownToken(int client, int kind, int identity, int targetTier)
{
    if (targetTier <= view_as<int>(TokenTier_Freelance) || targetTier >= RENOWN_TOKEN_TIER_COUNT)
    {
        return Craft_InvalidTier;
    }
    int sourceTier = targetTier - 1;
    Cookie sourceCookie = GetRenownTokenCookie(kind, identity, sourceTier);
    Cookie targetCookie = GetRenownTokenCookie(kind, identity, targetTier);
    if (!IsRenownPlayer(client) || sourceCookie == null || targetCookie == null)
    {
        return Craft_InvalidIdentity;
    }
    int required = g_CommandCraftCounts[targetTier];
    if (GetCookieInt(client, sourceCookie) < required)
    {
        return Craft_Insufficient;
    }
    AddCookieInt(client, sourceCookie, -required);
    AddCookieInt(client, targetCookie, 1);
    SavePlayerState(client);
    return Craft_Ok;
}

void GetRenownTokenIdentityName(int kind, int identity, char[] buffer, int maxlen)
{
    if (kind == RENOWN_TOKEN_KIND_CLASS && identity >= 0 && identity < 9)
    {
        FormatEx(buffer, maxlen, "%s class", g_RenownClassNames[identity]);
    }
    else if (kind == RENOWN_TOKEN_KIND_WEAPON && identity >= 0 && identity < 3)
    {
        FormatEx(buffer, maxlen, "%s weapon", g_RenownSlotNames[identity]);
    }
    else
    {
        strcopy(buffer, maxlen, "unknown");
    }
}

void SendRenownCraftResult(int client, bool asReply, RenownCraftResult result, int kind, int identity, int targetTier)
{
    if (result == Craft_InvalidTier)
    {
        RenownSay(client, asReply, "{error}Pick mercenary, commando or elite as the quality to craft.");
        return;
    }
    if (result == Craft_InvalidIdentity)
    {
        RenownSay(client, asReply, "{error}That is not a class or a weapon slot.");
        return;
    }
    char identityName[32];
    GetRenownTokenIdentityName(kind, identity, identityName, sizeof(identityName));
    int sourceTier = targetTier - 1;
    if (result == Craft_Insufficient)
    {
        RenownSay(client, asReply, "{error}One %s %s token takes %d %s tokens. You have %d.", g_RenownTokenTierNames[targetTier], identityName, g_CommandCraftCounts[targetTier], g_RenownTokenTierNames[sourceTier], GetRenownTokenCount(client, kind, identity, sourceTier));
        return;
    }
    RenownSay(client, asReply, "Crafted one {value}%s %s{reset} token.", g_RenownTokenTierNames[targetTier], identityName);
    RenownPlayClientSound(client, RENOWN_SOUND_TOKEN_PICKUP);
}

public Action CommandCraftToken(int client, int args)
{
    if (!IsRenownPlayer(client) || args < 3)
    {
        RenownReply(client, "Usage: sm_renown_craft <class|weapon> <class or slot> <mercenary|commando|elite>. Or craft in !renown > Tokens.");
        return Plugin_Handled;
    }
    char kindName[16], identityName[24], targetName[24];
    GetCmdArg(1, kindName, sizeof(kindName));
    GetCmdArg(2, identityName, sizeof(identityName));
    GetCmdArg(3, targetName, sizeof(targetName));
    int targetTier = FindTokenTier(targetName);
    int kind = -1;
    int identity = -1;
    if (StrEqual(kindName, "class", false))
    {
        kind = RENOWN_TOKEN_KIND_CLASS;
        identity = FindClassIndex(identityName);
    }
    else if (StrEqual(kindName, "weapon", false))
    {
        kind = RENOWN_TOKEN_KIND_WEAPON;
        identity = FindSlotIndex(identityName);
    }
    RenownCraftResult result = CraftRenownToken(client, kind, identity, targetTier);
    SendRenownCraftResult(client, true, result, kind, identity, targetTier);
    return Plugin_Handled;
}

public Action CommandUpgradeWeapon(int client, int args)
{
    if (!IsRenownPlayer(client) || args < 3)
    {
        RenownReply(client, "Usage: sm_renown_upgrade <class|weapon> <class or slot> <freelance|mercenary|commando|elite>");
        return Plugin_Handled;
    }
    char kind[16], identity[24], tierName[24];
    GetCmdArg(1, kind, sizeof(kind));
    GetCmdArg(2, identity, sizeof(identity));
    GetCmdArg(3, tierName, sizeof(tierName));
    int tier = FindTokenTier(tierName);
    if (tier < 0)
    {
        RenownReply(client, "{error}Unknown token quality.");
        return Plugin_Handled;
    }
    Cookie token = null;
    if (StrEqual(kind, "class", false))
    {
        int classIndex = FindClassIndex(identity);
        if (classIndex != -1) token = g_CookieClassTokens[classIndex][tier];
    }
    else if (StrEqual(kind, "weapon", false))
    {
        int slot = FindSlotIndex(identity);
        if (slot != -1) token = g_CookieWeaponTokens[slot][tier];
    }
    if (token == null || GetCookieInt(client, token) < 1)
    {
        RenownReply(client, "{error}You do not own that %s token at that quality.", kind);
        return Plugin_Handled;
    }
    // Slotting is permanent. The token remains owned; the actual MvM station
    // cash upgrade is still performed in-game and is never replaced by this.
    RenownReply(client, "Slotted the {value}%s %s %s{reset} token for good.", g_RenownTokenTierNames[tier], identity, kind);
    return Plugin_Handled;
}

int FindTokenTier(const char[] value)
{
    for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++) if (StrEqual(value, g_CommandTokenTiers[tier], false)) return tier;
    return -1;
}

int FindClassIndex(const char[] value)
{
    for (int index = 0; index < 9; index++) if (StrEqual(value, g_CommandClassNames[index], false)) return index;
    return -1;
}

int FindSlotIndex(const char[] value)
{
    for (int index = 0; index < 3; index++) if (StrEqual(value, g_CommandSlotNames[index], false)) return index;
    return -1;
}

int CountPlayerTokens(int client)
{
    int total = 0;
    for (int classIndex = 0; classIndex < 9; classIndex++) for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++) total = SaturatingAdd(total, GetCookieInt(client, g_CookieClassTokens[classIndex][tier]));
    for (int slot = 0; slot < 3; slot++) for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++) total = SaturatingAdd(total, GetCookieInt(client, g_CookieWeaponTokens[slot][tier]));
    return total;
}

public Action CommandSetMode(int client, int args)
{
    if (args < 1) { RenownReply(client, "Usage: sm_renown_mode <mission|expedition|aot>"); return Plugin_Handled; }
    char mode[24]; GetCmdArg(1, mode, sizeof(mode));
    if (StrEqual(mode, "mission", false)) strcopy(mode, sizeof(mode), "rift");
    if (!SetModeFromString(mode)) { RenownReply(client, "Usage: sm_renown_mode <mission|expedition|aot>"); return Plugin_Handled; }
    RenownReply(client, "Mode set to {value}%s{reset}.", GetModeDisplayName());
    return Plugin_Handled;
}

public Action CommandStartRun(int client, int args) { StartRenownRun(); RenownReply(client, "Started a {value}%s{reset}.", GetModeDisplayName()); return Plugin_Handled; }
public Action CommandSync(int client, int args) { FlushAllPlayers(); RenownReply(client, "Saved everyone to SQLite and queued a sync."); return Plugin_Handled; }
public Action CommandReloadContracts(int client, int args) { LoadContracts(); RegisterContractEventHooks(); RenownReply(client, "Loaded {value}%d{reset} contracts from the server store.", g_ContractCount); return Plugin_Handled; }

void ShowRenownMotd(int client, const char[] url)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || url[0] == '\0')
    {
        return;
    }

    KeyValues data = new KeyValues("data");
    data.SetString("cmd", "closed_htmlpage");
    data.SetString("msg", "renown.tf");
    data.SetString("title", url);
    data.SetNum("type", MOTDPANEL_TYPE_URL);
    data.SetNum("customsvr", 1);
    ShowVGUIPanel(client, "info", data, true);
    delete data;
}

void ShowRenownPublicPortal(int client)
{
    char publicUrl[256];
    GetConVarString(g_CvarPublicMotdUrl, publicUrl, sizeof(publicUrl));
    ShowRenownMotd(client, publicUrl);
}

#if defined _ripext_included_
void RequestMotdTicket(int client)
{
    char url[256], token[256], serverId[64], steamId[32];
    GetConVarString(g_CvarApiUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) || url[0] == '\0' || token[0] == '\0') { ShowRenownPublicPortal(client); return; }
    ReplaceString(url, sizeof(url), "/api/renown/server-sync", "/api/renown/motd-ticket", false);
    if (StrContains(url, "/api/renown/motd-ticket", false) == -1) StrCat(url, sizeof(url), "/api/renown/motd-ticket");
    JSONObject body = new JSONObject(); body.SetString("serverId", serverId); body.SetString("steamId", steamId);
    HTTPRequest request = new HTTPRequest(url); request.SetHeader("Authorization", "Bearer %s", token); request.SetHeader("Content-Type", "application/json"); request.Post(body, OnMotdTicketResponse, GetClientUserId(client)); delete body;
}

public void OnMotdTicketResponse(HTTPResponse response, any userId)
{
    // The ticket signs its holder in as the Steam account that asked for it.
    // A client slot can change hands while the request is in flight, so the
    // answer is matched to the player by user ID, never by slot.
    int client = GetClientOfUserId(userId);
    if (client == 0)
    {
        return;
    }
    if (response.Status != HTTPStatus_Created || !IsRenownPlayer(client)) { if (IsClientInGame(client)) ShowRenownPublicPortal(client); return; }
    JSONObject data = view_as<JSONObject>(response.Data); char ticket[160], apiUrl[256], motdUrl[448];
    if (!data.GetString("ticket", ticket, sizeof(ticket))) { ShowRenownPublicPortal(client); return; }
    GetConVarString(g_CvarApiUrl, apiUrl, sizeof(apiUrl)); FormatEx(motdUrl, sizeof(motdUrl), "%s/api/auth/steam/motd?ticket=%s", apiUrl, ticket); ShowRenownMotd(client, motdUrl);
}

void RequestRenownMatchMOTD(int client)
{
    if (!IsRenownPlayer(client) || g_RunId[0] == '\0')
    {
        return;
    }
    char url[256], token[256], serverId[64], steamId[32];
    GetConVarString(g_CvarApiUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    if (!GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) || url[0] == '\0' || token[0] == '\0')
    {
        ShowRenownPublicPortal(client);
        return;
    }
    ReplaceString(url, sizeof(url), "/server-sync", "/motd-ticket", false);
    if (StrContains(url, "/motd-ticket", false) == -1)
    {
        StrCat(url, sizeof(url), "/motd-ticket");
    }
    JSONObject body = new JSONObject();
    body.SetString("purpose", "match");
    body.SetString("runId", g_RunId);
    body.SetString("serverId", serverId);
    body.SetString("steamId", steamId);
    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.SetHeader("Content-Type", "application/json");
    request.Post(body, OnRenownMatchMotdTicketResponse, GetClientUserId(client));
    delete body;
}

public void OnRenownMatchMotdTicketResponse(HTTPResponse response, any userId)
{
    // Matched by user ID for the same reason as OnMotdTicketResponse.
    int client = GetClientOfUserId(userId);
    if (client == 0)
    {
        return;
    }
    if (response.Status != HTTPStatus_Created || !IsRenownPlayer(client))
    {
        if (IsClientInGame(client))
        {
            ShowRenownPublicPortal(client);
        }
        return;
    }
    JSONObject data = view_as<JSONObject>(response.Data);
    char ticket[160], apiUrl[256], motdUrl[448];
    if (!data.GetString("ticket", ticket, sizeof(ticket)))
    {
        ShowRenownPublicPortal(client);
        return;
    }
    GetConVarString(g_CvarApiUrl, apiUrl, sizeof(apiUrl));
    FormatEx(motdUrl, sizeof(motdUrl), "%s/api/auth/steam/motd?ticket=%s", apiUrl, ticket);
    ShowRenownMotd(client, motdUrl);
}
#endif
