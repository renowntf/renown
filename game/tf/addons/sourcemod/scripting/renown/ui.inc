#if defined _RENOWN_UI_INCLUDED
    #endinput
#endif
#define _RENOWN_UI_INCLUDED

char g_CommandClassNames[9][] = { "scout", "soldier", "pyro", "demoman", "heavy", "engineer", "medic", "sniper", "spy" };
char g_CommandSlotNames[3][] = { "primary", "secondary", "melee" };
char g_CommandTokenTiers[RENOWN_TOKEN_TIER_COUNT][] = { "freelance", "mercenary", "commando", "elite" };
int g_CommandCraftCounts[RENOWN_TOKEN_TIER_COUNT] = { 0, 20, 10, 5 };

void RegisterRenownCommands()
{
    RegConsoleCmd("sm_renown", CommandRenownPortal, "Open the Renown MOTD portal");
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
}

public Action CommandRenownPortal(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    char publicUrl[256];
    GetConVarString(g_CvarPublicMotdUrl, publicUrl, sizeof(publicUrl));
#if defined _ripext_included_
    RequestMotdTicket(client);
#else
    ShowRenownMotd(client, publicUrl);
#endif
    return Plugin_Handled;
}

public Action CommandEquipSpell(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    if (args < 1)
    {
        PrintRenownSpellSlot(client);
        ReplyToCommand(client, "Usage: sm_renown_spell <fireball|bats|healing_aura|meteor_shower|teleport|invisibility|plague|skeleton_horde>");
        return Plugin_Handled;
    }
    char value[32];
    GetCmdArg(1, value, sizeof(value));
    if (!EquipRenownSpell(client, value)) ReplyToCommand(client, "[Renown] You do not own that spell token or the spell name is invalid.");
    return Plugin_Handled;
}

public Action CommandRenownStats(int client, int args)
{
    if (!IsRenownPlayer(client)) return Plugin_Handled;
    EnsureWeeklyBoostPeriod(client);
    PrintToChat(client, "[Renown] Career %d · %d XP | Season %d · %d XP | Support %d XP", GetCareerLevel(client), GetCookieInt(client, g_CookieCareerXp), GetSeasonLevel(client), GetCookieInt(client, g_CookieSeasonXp), GetCookieInt(client, g_CookieTeamSupportXp));
    PrintToChat(client, "[Renown] K/D %d/%d · damage %d · healing %d · credits %d · waves %d", g_Stats[client][Stat_Kills], g_Stats[client][Stat_Deaths], g_Stats[client][Stat_Damage], g_Stats[client][Stat_Healing], g_Stats[client][Stat_CreditsCollected], g_Stats[client][Stat_WavesCleared]);
    PrintToChat(client, "[Renown] time %d:%02d · best wave %d · Missions %d · ducks %d · 2x bank %d/%d", g_Stats[client][Stat_TimePlayedSeconds] / 60, g_Stats[client][Stat_TimePlayedSeconds] % 60, g_Stats[client][Stat_BestWave], g_Stats[client][Stat_MissionsCompleted], g_Stats[client][Stat_DucksEarned], g_WeeklyBoostConsumed[client], RENOWN_WEEKLY_BOOST_CAP);
    PrintToChat(client, "[Renown] tokens: %d total · Spell Shards %d · spell slot: use sm_renown_spell", CountPlayerTokens(client), GetRenownSpellShards(client));
    return Plugin_Handled;
}

public Action CommandSpellShop(int client, int args)
{
    if (!IsRenownPlayer(client))
    {
        return Plugin_Handled;
    }
    PrintToChat(client, "[Renown] Free Armory · %d Spell Shards", GetRenownSpellShards(client));
    PrintToChat(client, "[Renown] sm_renown_buy_spell <spell-fireball|spell-bats|spell-healing-aura|spell-meteor-shower|spell-teleport|spell-invisibility|spell-plague|spell-skeleton-horde|golden-finish> <primary|secondary|melee>");
    return Plugin_Handled;
}

public Action CommandBuySpell(int client, int args)
{
    if (!IsRenownPlayer(client) || args < 2)
    {
        ReplyToCommand(client, "Usage: sm_renown_buy_spell <shop-id> <primary|secondary|melee>");
        return Plugin_Handled;
    }
    char itemName[40], slotName[16];
    GetCmdArg(1, itemName, sizeof(itemName));
    GetCmdArg(2, slotName, sizeof(slotName));
    int item = FindRenownShopItem(itemName);
    int slot = FindSlotIndex(slotName);
    RenownShopPurchaseResult result = PurchaseRenownSpellImprint(client, item, slot);
    if (result == ShopPurchase_Ok)
    {
        ReplyToCommand(client, "[Renown] %s purchased and applied to %s.", g_RenownShopLabels[item], slotName);
    }
    else if (result == ShopPurchase_Owned)
    {
        ReplyToCommand(client, "[Renown] You already own that imprint.");
    }
    else if (result == ShopPurchase_Insufficient)
    {
        ReplyToCommand(client, "[Renown] You need %d Spell Shards; you have %d.", g_RenownShopCosts[item], GetRenownSpellShards(client));
    }
    else
    {
        ReplyToCommand(client, "[Renown] Invalid shop item or slot. Golden finish can only use melee.");
    }
    return Plugin_Handled;
}

public Action CommandCraftToken(int client, int args)
{
    if (!IsRenownPlayer(client) || args < 3)
    {
        ReplyToCommand(client, "Usage: sm_renown_craft <class|weapon> <class|slot> <mercenary|commando|elite>");
        return Plugin_Handled;
    }
    char kind[16], identity[24], targetName[24];
    GetCmdArg(1, kind, sizeof(kind));
    GetCmdArg(2, identity, sizeof(identity));
    GetCmdArg(3, targetName, sizeof(targetName));
    int targetTier = FindTokenTier(targetName);
    if (targetTier <= view_as<int>(TokenTier_Freelance))
    {
        ReplyToCommand(client, "[Renown] Target tier must be mercenary, commando, or elite.");
        return Plugin_Handled;
    }
    int sourceTier = targetTier - 1;
    int classIndex = -1;
    int slot = -1;
    Cookie sourceCookie = null;
    Cookie targetCookie = null;
    if (StrEqual(kind, "class", false))
    {
        classIndex = FindClassIndex(identity);
        if (classIndex != -1)
        {
            sourceCookie = g_CookieClassTokens[classIndex][sourceTier];
            targetCookie = g_CookieClassTokens[classIndex][targetTier];
        }
    }
    else if (StrEqual(kind, "weapon", false))
    {
        slot = FindSlotIndex(identity);
        if (slot != -1)
        {
            sourceCookie = g_CookieWeaponTokens[slot][sourceTier];
            targetCookie = g_CookieWeaponTokens[slot][targetTier];
        }
    }
    if (sourceCookie == null || targetCookie == null)
    {
        ReplyToCommand(client, "[Renown] Use a valid class or weapon slot.");
        return Plugin_Handled;
    }
    int required = g_CommandCraftCounts[targetTier];
    if (GetCookieInt(client, sourceCookie) < required)
    {
        ReplyToCommand(client, "[Renown] You need %d %s tokens to craft one %s token.", required, g_CommandTokenTiers[sourceTier], g_CommandTokenTiers[targetTier]);
        return Plugin_Handled;
    }
    AddCookieInt(client, sourceCookie, -required);
    AddCookieInt(client, targetCookie, 1);
    SavePlayerState(client);
    ReplyToCommand(client, "[Renown] Crafted 1 %s %s token.", g_CommandTokenTiers[targetTier], kind);
    return Plugin_Handled;
}

public Action CommandUpgradeWeapon(int client, int args)
{
    if (!IsRenownPlayer(client) || args < 3)
    {
        ReplyToCommand(client, "Usage: sm_renown_upgrade <class|weapon> <class|slot> <freelance|mercenary|commando|elite>");
        return Plugin_Handled;
    }
    char kind[16], identity[24], tierName[24];
    GetCmdArg(1, kind, sizeof(kind));
    GetCmdArg(2, identity, sizeof(identity));
    GetCmdArg(3, tierName, sizeof(tierName));
    int tier = FindTokenTier(tierName);
    if (tier < 0)
    {
        ReplyToCommand(client, "[Renown] Unknown token quality.");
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
        ReplyToCommand(client, "[Renown] You do not own the corresponding %s token at that quality.", kind);
        return Plugin_Handled;
    }
    // Slotting is permanent. The token remains owned; the actual MvM station
    // cash upgrade is still performed in-game and is never replaced by this.
    ReplyToCommand(client, "[Renown] %s %s token slotted permanently at %s quality.", kind, identity, g_CommandTokenTiers[tier]);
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
    if (args < 1) { ReplyToCommand(client, "Usage: sm_renown_mode <mission|expedition|aot>"); return Plugin_Handled; }
    char mode[24]; GetCmdArg(1, mode, sizeof(mode));
    if (StrEqual(mode, "mission", false)) strcopy(mode, sizeof(mode), "rift");
    if (!SetModeFromString(mode)) { ReplyToCommand(client, "Usage: sm_renown_mode <mission|expedition|aot>"); return Plugin_Handled; }
    ReplyToCommand(client, "[Renown] Mode set to %s.", GetModeDisplayName());
    return Plugin_Handled;
}

public Action CommandStartRun(int client, int args) { StartRenownRun(); ReplyToCommand(client, "[Renown] Started %s.", GetModeDisplayName()); return Plugin_Handled; }
public Action CommandSync(int client, int args) { FlushAllPlayers(); ReplyToCommand(client, "[Renown] SQLite flushed and sync queued."); return Plugin_Handled; }
public Action CommandReloadContracts(int client, int args) { LoadContracts(); RegisterContractEventHooks(); ReplyToCommand(client, "[Renown] %d server-side contracts loaded.", g_ContractCount); return Plugin_Handled; }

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
