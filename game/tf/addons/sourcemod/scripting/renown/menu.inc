#if defined _RENOWN_MENU_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_INCLUDED

// The !renown menu. Every screen is rebuilt from live state when it opens,
// every select handler re-checks the player and the balance before acting,
// and every action goes through the same function as its console command.

#define RENOWN_PANEL_KEY_BACK 8
#define RENOWN_PANEL_KEY_EXIT 10

int g_RenownContractsMenuFirst[MAXPLAYERS + 1];

void ShowRenownMainMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownMainMenuHandler);
    menu.SetTitle("Renown\n%s on %s\n ", GetModeDisplayName(), g_CurrentMap);
    menu.AddItem("operation", "Operation");
    if (GetConfiguredRenownPlaylist() >= 0)
    {
        menu.AddItem("playlist", "Playlist");
    }
    menu.AddItem("record", "My record");
    menu.AddItem("contracts", "Contracts");
    menu.AddItem("tokens", "Tokens");
    menu.AddItem("spells", "Spells");
    menu.AddItem("armory", "Free armory");
    menu.AddItem("portal", "Open the web portal");
    menu.ExitButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownMainMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[16];
    if (!menu.GetItem(item, info, sizeof(info)))
    {
        return 0;
    }
    if (StrEqual(info, "operation"))
    {
        ShowRenownOperationPanel(client);
    }
    else if (StrEqual(info, "playlist"))
    {
        ShowRenownPlaylistPanel(client);
    }
    else if (StrEqual(info, "record"))
    {
        ShowRenownRecordPanel(client);
    }
    else if (StrEqual(info, "contracts"))
    {
        ShowRenownContractsMenu(client, 0);
    }
    else if (StrEqual(info, "tokens"))
    {
        ShowRenownTokensMenu(client);
    }
    else if (StrEqual(info, "spells"))
    {
        ShowRenownSpellsMenu(client, 0);
    }
    else if (StrEqual(info, "armory"))
    {
        ShowRenownArmoryMenu(client, 0);
    }
    else if (StrEqual(info, "portal"))
    {
        OpenRenownPortal(client);
    }
    return 0;
}

// Read-only panels end with "8. Back" and "0. Exit", like the paginated menus.
void DrawRenownPanelFooter(Panel panel)
{
    panel.DrawText(" ");
    panel.CurrentKey = RENOWN_PANEL_KEY_BACK;
    panel.DrawItem("Back");
    panel.CurrentKey = RENOWN_PANEL_KEY_EXIT;
    panel.DrawItem("Exit");
}

void DrawRenownPanelLine(Panel panel, const char[] format, any ...)
{
    char line[192];
    VFormat(line, sizeof(line), format, 3);
    panel.DrawText(line);
}

// Panels are deleted right after Send, so the handler never touches the
// handle it is given.
public int RenownMainPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action == MenuAction_Select && key == RENOWN_PANEL_KEY_BACK && IsRenownPlayer(client))
    {
        ShowRenownMainMenu(client);
    }
    return 0;
}

int GetRenownStarsSoFar()
{
    int waves = g_RunBestWave < RENOWN_MAX_WAVE_RECORDS ? g_RunBestWave : RENOWN_MAX_WAVE_RECORDS;
    int stars = 0;
    for (int wave = 0; wave < waves; wave++)
    {
        stars += g_WaveStars[wave];
    }
    return stars;
}

void ShowRenownOperationPanel(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Panel panel = new Panel();
    panel.SetTitle("Operation");
    DrawRenownPanelLine(panel, "Mode: %s", GetModeDisplayName());
    DrawRenownPanelLine(panel, "Map: %s", g_CurrentMap);
    DrawRenownPanelLine(panel, "Mission: %s", g_CurrentMission[0] != '\0' ? g_CurrentMission : "not set yet");
    if (g_Wave < 1)
    {
        panel.DrawText("Wave: not started");
    }
    else if (g_Mode == Mode_Expedition)
    {
        DrawRenownPanelLine(panel, "Wave: %d, no end", g_Wave);
    }
    else
    {
        DrawRenownPanelLine(panel, "Wave: %d of %d", g_Wave, GetRenownTotalWaves());
    }
    if (g_RunActive)
    {
        int duration = GetRunDurationSeconds();
        DrawRenownPanelLine(panel, "Run time: %d:%02d", duration / 60, duration % 60);
    }
    else
    {
        panel.DrawText("Run time: between runs");
    }
    DrawRenownPanelLine(panel, "Stars so far: %d", GetRenownStarsSoFar());
    if (IsRenownExtractionActive())
    {
        DrawRenownPanelLine(panel, "Your haul: %d XP", GetRenownHaul(client));
        if (IsRenownExtractionOpen())
        {
            DrawRenownPanelLine(panel, "Extraction: open, %d seconds left", GetRenownExtractionSecondsLeft());
        }
        else if (GetRenownExtractionWavesLeft() < 1)
        {
            panel.DrawText("Extraction: opens when the next wave starts");
        }
        else
        {
            int extractionWaves = GetRenownExtractionWavesLeft();
            DrawRenownPanelLine(panel, "Extraction: in %d wave%s", extractionWaves, extractionWaves == 1 ? "" : "s");
        }
    }
    float now = GetGameTime();
    if (g_RandomEventMultiplier > 1 && now < g_RandomEventEndsAt)
    {
        int left = RoundToCeil(g_RandomEventEndsAt - now);
        DrawRenownPanelLine(panel, "Credit Surge: %dx XP, %d:%02d left", g_RandomEventMultiplier, left / 60, left % 60);
    }
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownMainPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

void ShowRenownPlaylistPanel(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int configured = GetConfiguredRenownPlaylist();
    Panel panel = new Panel();
    panel.SetTitle("Playlist");
    if (configured < 0)
    {
        panel.DrawText("This server is not on a playlist.");
    }
    else if (!g_PlaylistActive)
    {
        DrawRenownPanelLine(panel, "%s", g_RenownPlaylistLabels[configured]);
        panel.DrawText("Schedule unavailable: plain rules on this map.");
    }
    else
    {
        char current[192];
        GetRenownPlaylistCurrentLabel(current, sizeof(current));
        DrawRenownPanelLine(panel, "%s", g_RenownPlaylistLabels[g_Playlist.playlist]);
        DrawRenownPanelLine(panel, "Now: %s", current);
        panel.DrawText(" ");
        bool anyModifier = false;
        for (int index = 0; index < RENOWN_MODIFIER_COUNT; index++)
        {
            if (RenownModifierActive(view_as<RenownModifier>(index)))
            {
                anyModifier = true;
                DrawRenownPanelLine(panel, "%s: %s", g_RenownModifierLabels[index], g_RenownModifierDescriptions[index]);
            }
        }
        if (!anyModifier)
        {
            panel.DrawText("No modifiers this window.");
        }
        if (g_RenownPlaylistXpMultiplier != 1.0)
        {
            char multiplier[16];
            FormatRenownMultiplier(g_RenownPlaylistXpMultiplier, multiplier, sizeof(multiplier));
            DrawRenownPanelLine(panel, "Credit XP: %sx", multiplier);
        }
        panel.DrawText(" ");
        if (g_Playlist.windowEndsAt > 0)
        {
            char duration[32];
            FormatRenownDuration(g_Playlist.windowEndsAt - GetTime(), duration, sizeof(duration));
            DrawRenownPanelLine(panel, "Window ends in %s", duration);
        }
        if (g_Playlist.nextMap[0] != '\0')
        {
            DrawRenownPanelLine(panel, "%s: %s on %s", g_PlaylistOutOfWindow ? "After this run" : "Next", g_Playlist.nextTitle, g_Playlist.nextMap);
        }
    }
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownMainPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

void ShowRenownRecordPanel(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    EnsureWeeklyBoostPeriod(client);
    char played[32];
    FormatRenownPlayTime(g_Stats[client][Stat_TimePlayedSeconds], played, sizeof(played));
    Panel panel = new Panel();
    panel.SetTitle("My record");
    DrawRenownPanelLine(panel, "Career level %d, %d XP", GetCareerLevel(client), GetCookieInt(client, g_CookieCareerXp));
    DrawRenownPanelLine(panel, "Season level %d, %d XP", GetSeasonLevel(client), GetCookieInt(client, g_CookieSeasonXp));
    DrawRenownPanelLine(panel, "Support XP %d", GetCookieInt(client, g_CookieTeamSupportXp));
    panel.DrawText(" ");
    DrawRenownPanelLine(panel, "Kills %d, deaths %d, assists %d", g_Stats[client][Stat_Kills], g_Stats[client][Stat_Deaths], g_Stats[client][Stat_Assists]);
    DrawRenownPanelLine(panel, "Damage %d, healing %d", g_Stats[client][Stat_Damage], g_Stats[client][Stat_Healing]);
    DrawRenownPanelLine(panel, "Credits %d, revives %d", g_Stats[client][Stat_CreditsCollected], g_Stats[client][Stat_Revives]);
    DrawRenownPanelLine(panel, "Waves %d, best wave %d", g_Stats[client][Stat_WavesCleared], g_Stats[client][Stat_BestWave]);
    DrawRenownPanelLine(panel, "Missions %d, ducks %d", g_Stats[client][Stat_MissionsCompleted], g_Stats[client][Stat_DucksEarned]);
    DrawRenownPanelLine(panel, "Extractions %d, best haul %d XP", g_Stats[client][Stat_Extractions], g_Stats[client][Stat_BestHaul]);
    DrawRenownPanelLine(panel, "Played %s", played);
    panel.DrawText(" ");
    if (GetCookieInt(client, g_CookieWeeklyBoostUnlocked) == 1)
    {
        DrawRenownPanelLine(panel, "2x XP bank: %d of %d used", g_WeeklyBoostConsumed[client], RENOWN_WEEKLY_BOOST_CAP);
    }
    else
    {
        DrawRenownPanelLine(panel, "2x XP bank: locked, %d of %d dailies", GetCookieInt(client, g_CookieWeeklyDailyStreak), RENOWN_WEEKLY_STREAK_GOAL);
    }
    DrawRenownPanelLine(panel, "Tokens %d, Spell Shards %d", CountPlayerTokens(client), GetRenownSpellShards(client));
    char equipped[32];
    GetClientCookie(client, g_CookieEquippedSpell, equipped, sizeof(equipped));
    int spell = FindRenownSpell(equipped);
    DrawRenownPanelLine(panel, "Spell: %s", spell == -1 ? "none equipped" : g_RenownSpellLabels[spell]);
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownMainPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

// ---- Contracts ----------------------------------------------------------

bool IsRenownContractInPlay(int contract)
{
    if (contract < 0 || contract >= g_ContractCount)
    {
        return false;
    }
    if (!MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
    {
        return false;
    }
    if (g_ContractMission[contract][0] != '\0' && !MatchesText(g_ContractMission[contract], "any") && !MatchesText(g_CurrentMission, g_ContractMission[contract]))
    {
        return false;
    }
    return true;
}

// Reads progress without touching it. A contract whose period has rolled over
// shows as fresh, which is what the next progress event will make it.
int GetRenownContractDisplayProgress(int client, int contract, bool &completed)
{
    completed = false;
    if (g_ContractPeriod[client][contract] != GetContractPeriod(contract))
    {
        return 0;
    }
    completed = g_ContractCompleted[client][contract];
    return g_ContractProgress[client][contract];
}

void ShowRenownContractsMenu(int client, int firstItem)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownContractsMenuHandler);
    int total = 0;
    int done = 0;
    char display[160];
    // Open contracts first, finished ones after.
    for (int pass = 0; pass < 2; pass++)
    {
        for (int contract = 0; contract < g_ContractCount; contract++)
        {
            // A bonus objective is listed inside its contract.
            if (!IsRenownContractInPlay(contract) || g_ContractParent[contract] != RENOWN_CONTRACT_NO_PARENT)
            {
                continue;
            }
            bool completed;
            int progress = GetRenownContractDisplayProgress(client, contract, completed);
            if (completed != (pass == 1))
            {
                continue;
            }
            total++;
            if (completed)
            {
                done++;
                FormatEx(display, sizeof(display), "%s (done)", g_ContractDisplayNames[contract]);
            }
            else
            {
                FormatEx(display, sizeof(display), "%s  %d/%d", g_ContractDisplayNames[contract], progress, g_ContractTarget[contract]);
            }
            menu.AddItem(g_ContractIds[contract], display);
        }
    }
    if (total == 0)
    {
        menu.AddItem("", "No contracts count on this map", ITEMDRAW_DISABLED);
    }
    menu.SetTitle("Contracts\n%d of %d done on this map\n ", done, total);
    menu.ExitBackButton = true;
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownContractsMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownMainMenu(client);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char contractId[64];
    if (!menu.GetItem(item, contractId, sizeof(contractId)))
    {
        return 0;
    }
    g_RenownContractsMenuFirst[client] = menu.Selection;
    // The contract list can be reloaded from the backend while this menu is
    // open, so look the contract up again by ID.
    int contract = FindContractIndex(contractId);
    if (contract == -1)
    {
        RenownChat(client, "{error}That contract is no longer in rotation.");
        ShowRenownContractsMenu(client, 0);
        return 0;
    }
    ShowRenownContractPanel(client, contract);
    return 0;
}

void ShowRenownContractPanel(int client, int contract)
{
    if (!IsRenownPlayer(client) || contract < 0 || contract >= g_ContractCount)
    {
        return;
    }
    bool completed;
    int progress = GetRenownContractDisplayProgress(client, contract, completed);
    Panel panel = new Panel();
    panel.SetTitle(g_ContractDisplayNames[contract]);
    if (completed)
    {
        panel.DrawText("Complete");
    }
    else
    {
        DrawRenownPanelLine(panel, "Progress: %d of %d", progress, g_ContractTarget[contract]);
    }
    int objectives[8];
    int objectiveCount = GetContractObjectives(contract, objectives, sizeof(objectives));
    for (int index = 0; index < objectiveCount; index++)
    {
        int objective = objectives[index];
        bool objectiveDone;
        int counted = GetRenownContractDisplayProgress(client, objective, objectiveDone);
        DrawRenownPanelLine(panel, "Bonus: %s  %d/%d  (+%d each)%s", g_ContractDisplayNames[objective], counted, g_ContractTarget[objective], g_ContractPoints[objective], objectiveDone ? "  done" : "");
    }
    if (StrEqual(g_ContractCadence[contract], "daily", false))
    {
        panel.DrawText("Resets every day");
    }
    else if (StrEqual(g_ContractCadence[contract], "weekly", false))
    {
        panel.DrawText("Resets every week");
    }
    else if (StrEqual(g_ContractCadence[contract], "loop", false))
    {
        panel.DrawText("Team contract, starts over when done");
    }
    else
    {
        panel.DrawText("Lasts the whole season");
    }
    if (g_ContractRewardCosmetic[contract][0] != '\0')
    {
        DrawRenownPanelLine(panel, "Reward: %s", g_ContractRewardCosmetic[contract]);
    }
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownContractPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

public int RenownContractPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action == MenuAction_Select && key == RENOWN_PANEL_KEY_BACK && IsRenownPlayer(client))
    {
        ShowRenownContractsMenu(client, g_RenownContractsMenuFirst[client]);
    }
    return 0;
}

// ---- Tokens and crafting ------------------------------------------------

int CountRenownTokensOfKind(int client, int kind)
{
    int identities = kind == RENOWN_TOKEN_KIND_CLASS ? 9 : 3;
    int total = 0;
    for (int identity = 0; identity < identities; identity++)
    {
        for (int tier = 0; tier < RENOWN_TOKEN_TIER_COUNT; tier++)
        {
            total = SaturatingAdd(total, GetRenownTokenCount(client, kind, identity, tier));
        }
    }
    return total;
}

void ShowRenownTokensMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownTokensMenuHandler);
    menu.SetTitle("Tokens\nCraft up: %d Freelance make 1 Mercenary,\n%d Mercenary make 1 Commando, %d Commando make 1 Elite\n ", g_CommandCraftCounts[1], g_CommandCraftCounts[2], g_CommandCraftCounts[3]);
    char display[64];
    FormatEx(display, sizeof(display), "Class tokens (%d)", CountRenownTokensOfKind(client, RENOWN_TOKEN_KIND_CLASS));
    menu.AddItem("0", display);
    FormatEx(display, sizeof(display), "Weapon tokens (%d)", CountRenownTokensOfKind(client, RENOWN_TOKEN_KIND_WEAPON));
    menu.AddItem("1", display);
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownTokensMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownMainMenu(client);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[8];
    if (!menu.GetItem(item, info, sizeof(info)))
    {
        return 0;
    }
    int kind = StringToInt(info);
    if (kind == RENOWN_TOKEN_KIND_CLASS || kind == RENOWN_TOKEN_KIND_WEAPON)
    {
        ShowRenownTokenIdentityMenu(client, kind, 0);
    }
    return 0;
}

void ShowRenownTokenIdentityMenu(int client, int kind, int firstItem)
{
    if (!IsRenownPlayer(client) || (kind != RENOWN_TOKEN_KIND_CLASS && kind != RENOWN_TOKEN_KIND_WEAPON))
    {
        return;
    }
    Menu menu = new Menu(RenownTokenIdentityMenuHandler);
    menu.SetTitle("%s tokens\nFreelance / Mercenary / Commando / Elite\n ", kind == RENOWN_TOKEN_KIND_CLASS ? "Class" : "Weapon");
    int identities = kind == RENOWN_TOKEN_KIND_CLASS ? 9 : 3;
    char info[16], display[96];
    for (int identity = 0; identity < identities; identity++)
    {
        FormatEx(info, sizeof(info), "%d %d", kind, identity);
        FormatEx(display, sizeof(display), "%s  %d / %d / %d / %d",
            kind == RENOWN_TOKEN_KIND_CLASS ? g_RenownClassNames[identity] : g_RenownSlotNames[identity],
            GetRenownTokenCount(client, kind, identity, 0),
            GetRenownTokenCount(client, kind, identity, 1),
            GetRenownTokenCount(client, kind, identity, 2),
            GetRenownTokenCount(client, kind, identity, 3));
        menu.AddItem(info, display);
    }
    menu.ExitBackButton = true;
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownTokenIdentityMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownTokensMenu(client);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[16];
    if (!menu.GetItem(item, info, sizeof(info)))
    {
        return 0;
    }
    int kind, identity, unused;
    if (!ParseRenownMenuInfo(info, kind, identity, unused))
    {
        return 0;
    }
    ShowRenownCraftMenu(client, kind, identity);
    return 0;
}

// Menu item info holds up to three small numbers separated by spaces.
bool ParseRenownMenuInfo(const char[] info, int &first, int &second, int &third)
{
    char parts[3][8];
    int count = ExplodeString(info, " ", parts, sizeof(parts), sizeof(parts[]));
    if (count < 2)
    {
        return false;
    }
    first = StringToInt(parts[0]);
    second = StringToInt(parts[1]);
    third = count >= 3 ? StringToInt(parts[2]) : -1;
    return true;
}

void ShowRenownCraftMenu(int client, int kind, int identity)
{
    if (!IsRenownPlayer(client) || GetRenownTokenCookie(kind, identity, 0) == null)
    {
        return;
    }
    char identityName[32];
    GetRenownTokenIdentityName(kind, identity, identityName, sizeof(identityName));
    Menu menu = new Menu(RenownCraftMenuHandler);
    menu.SetTitle("%s tokens\nFreelance %d, Mercenary %d, Commando %d, Elite %d\n ", identityName,
        GetRenownTokenCount(client, kind, identity, 0),
        GetRenownTokenCount(client, kind, identity, 1),
        GetRenownTokenCount(client, kind, identity, 2),
        GetRenownTokenCount(client, kind, identity, 3));
    char info[16], display[96];
    for (int targetTier = 1; targetTier < RENOWN_TOKEN_TIER_COUNT; targetTier++)
    {
        int sourceTier = targetTier - 1;
        int owned = GetRenownTokenCount(client, kind, identity, sourceTier);
        int needed = g_CommandCraftCounts[targetTier];
        FormatEx(info, sizeof(info), "%d %d %d", kind, identity, targetTier);
        FormatEx(display, sizeof(display), "Craft %s (%d of %d %s)", g_RenownTokenTierNames[targetTier], owned, needed, g_RenownTokenTierNames[sourceTier]);
        menu.AddItem(info, display, owned >= needed ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED);
    }
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownCraftMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    char info[16];
    int kind, identity, targetTier;
    if (action == MenuAction_Cancel)
    {
        // Every item carries the kind, so the first one tells Back where to go.
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client) && menu.GetItem(0, info, sizeof(info)) && ParseRenownMenuInfo(info, kind, identity, targetTier))
        {
            ShowRenownTokenIdentityMenu(client, kind, 0);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    if (!menu.GetItem(item, info, sizeof(info)) || !ParseRenownMenuInfo(info, kind, identity, targetTier))
    {
        return 0;
    }
    // CraftRenownToken re-reads the balance, so a menu left open while tokens
    // changed cannot overspend.
    RenownCraftResult result = CraftRenownToken(client, kind, identity, targetTier);
    SendRenownCraftResult(client, false, result, kind, identity, targetTier);
    ShowRenownCraftMenu(client, kind, identity);
    return 0;
}

// ---- Spells -------------------------------------------------------------

void ShowRenownSpellsMenu(int client, int firstItem)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    char equipped[32];
    GetClientCookie(client, g_CookieEquippedSpell, equipped, sizeof(equipped));
    int equippedSpell = FindRenownSpell(equipped);
    Menu menu = new Menu(RenownSpellsMenuHandler);
    menu.SetTitle("Spells\nOne spell type can be equipped at a time.\nEquipped: %s\n ", equippedSpell == -1 ? "none" : g_RenownSpellLabels[equippedSpell]);
    char display[64];
    for (int spell = 0; spell < RENOWN_MAX_SPELLS; spell++)
    {
        int tokens = GetCookieInt(client, g_CookieSpellTokens[spell]);
        if (spell == equippedSpell)
        {
            FormatEx(display, sizeof(display), "%s x%d (equipped)", g_RenownSpellLabels[spell], tokens);
        }
        else
        {
            FormatEx(display, sizeof(display), "%s x%d", g_RenownSpellLabels[spell], tokens);
        }
        menu.AddItem(g_RenownSpellIds[spell], display, tokens > 0 && spell != equippedSpell ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED);
    }
    menu.ExitBackButton = true;
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownSpellsMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownMainMenu(client);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char spellId[32];
    if (!menu.GetItem(item, spellId, sizeof(spellId)))
    {
        return 0;
    }
    int firstItem = menu.Selection;
    // Same path as sm_renown_spell, which checks ownership again.
    if (!EquipRenownSpell(client, spellId))
    {
        RenownChat(client, "{error}You do not own that spell anymore.");
    }
    ShowRenownSpellsMenu(client, firstItem);
    return 0;
}

// ---- Free armory --------------------------------------------------------

int FindRenownShopItemByAttribute(const char[] attribute)
{
    if (attribute[0] == '\0')
    {
        return -1;
    }
    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        if (StrEqual(attribute, g_RenownShopAttributes[item], false))
        {
            return item;
        }
    }
    return -1;
}

void ShowRenownArmoryMenu(int client, int firstItem)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    int shards = GetRenownSpellShards(client);
    Menu menu = new Menu(RenownArmoryMenuHandler);
    menu.SetTitle("Free armory\nSpell Shards: %d\nEach imprint is bought once and stays on its slot.\n ", shards);
    char info[8], display[96];
    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        IntToString(item, info, sizeof(info));
        bool owned = GetCookieInt(client, g_CookieSpellShopOwned[item]) > 0;
        if (owned)
        {
            FormatEx(display, sizeof(display), "%s (owned)", g_RenownShopLabels[item]);
        }
        else
        {
            FormatEx(display, sizeof(display), "%s  %d shards", g_RenownShopLabels[item], g_RenownShopCosts[item]);
        }
        menu.AddItem(info, display, !owned && shards >= g_RenownShopCosts[item] ? ITEMDRAW_DEFAULT : ITEMDRAW_DISABLED);
    }
    menu.ExitBackButton = true;
    menu.DisplayAt(client, firstItem, MENU_TIME_FOREVER);
}

public int RenownArmoryMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownMainMenu(client);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[8];
    if (!menu.GetItem(item, info, sizeof(info)))
    {
        return 0;
    }
    int shopItem = StringToInt(info);
    if (shopItem < 0 || shopItem >= RENOWN_MAX_SPELL_SHOP_ITEMS)
    {
        return 0;
    }
    // Balances can change while the menu is open, so check before moving on.
    if (GetCookieInt(client, g_CookieSpellShopOwned[shopItem]) > 0)
    {
        SendRenownPurchaseResult(client, false, ShopPurchase_Owned, shopItem, 0);
        ShowRenownArmoryMenu(client, menu.Selection);
        return 0;
    }
    if (GetRenownSpellShards(client) < g_RenownShopCosts[shopItem])
    {
        SendRenownPurchaseResult(client, false, ShopPurchase_Insufficient, shopItem, 0);
        ShowRenownArmoryMenu(client, menu.Selection);
        return 0;
    }
    ShowRenownArmorySlotMenu(client, shopItem);
    return 0;
}

void ShowRenownArmorySlotMenu(int client, int shopItem)
{
    if (!IsRenownPlayer(client) || shopItem < 0 || shopItem >= RENOWN_MAX_SPELL_SHOP_ITEMS)
    {
        return;
    }
    Menu menu = new Menu(RenownArmorySlotMenuHandler);
    menu.SetTitle("%s\nCosts %d Spell Shards. You have %d.\nPick the weapon slot.\n ", g_RenownShopLabels[shopItem], g_RenownShopCosts[shopItem], GetRenownSpellShards(client));
    char info[16], display[96], attribute[64];
    bool meleeOnly = shopItem == RENOWN_MAX_SPELL_SHOP_ITEMS - 1;
    for (int slot = 0; slot < 3; slot++)
    {
        FormatEx(info, sizeof(info), "%d %d", shopItem, slot);
        GetClientCookie(client, g_CookieWeaponSpell[slot], attribute, sizeof(attribute));
        int current = FindRenownShopItemByAttribute(attribute);
        if (current != -1)
        {
            FormatEx(display, sizeof(display), "%s (replaces %s)", g_RenownShopSlotNames[slot], g_RenownShopLabels[current]);
        }
        else
        {
            strcopy(display, sizeof(display), g_RenownShopSlotNames[slot]);
        }
        menu.AddItem(info, display, meleeOnly && slot != 2 ? ITEMDRAW_DISABLED : ITEMDRAW_DEFAULT);
    }
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownArmorySlotMenuHandler(Menu menu, MenuAction action, int client, int item)
{
    if (action == MenuAction_End)
    {
        delete menu;
        return 0;
    }
    if (action == MenuAction_Cancel)
    {
        if (item == MenuCancel_ExitBack && IsRenownPlayer(client))
        {
            ShowRenownArmoryMenu(client, 0);
        }
        return 0;
    }
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    char info[16];
    int shopItem, slot, unused;
    if (!menu.GetItem(item, info, sizeof(info)) || !ParseRenownMenuInfo(info, shopItem, slot, unused))
    {
        return 0;
    }
    // Same path as sm_renown_buy_spell. It validates the item, the slot,
    // ownership and the shard balance again before spending anything.
    RenownShopPurchaseResult result = PurchaseRenownSpellImprint(client, shopItem, slot);
    SendRenownPurchaseResult(client, false, result, shopItem, slot);
    ShowRenownArmoryMenu(client, 0);
    return 0;
}
