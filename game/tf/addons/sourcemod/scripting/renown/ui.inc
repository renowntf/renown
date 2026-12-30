#if defined _RENOWN_UI_INCLUDED
    #endinput
#endif
#define _RENOWN_UI_INCLUDED

// The console commands: every sm_renown_* registration, and the ones that
// belong to no other feature (menu, portal, stats, admin run control).
// Tokens are in tokens.inc, spells in spells.inc and spellshop.inc, the
// portal window in motd.inc.

void RegisterRenownCommands()
{
    RegConsoleCmd("sm_renown", CommandRenownMenu, "Open the Renown menu, or one screen of it: !renown contracts");
    RegConsoleCmd("sm_guide", CommandRenownGuide, "Open the Renown guide: commands, Australium bars, tokens and spells");
    RegConsoleCmd("sm_bars", CommandRenownBars, "Renown: your Australium bars and how to earn them");
    // One chat command per menu screen, named as the screen (menu.inc), and
    // the words players try first (menu_more.inc). Each opens a screen.
    // sm_help is SourceMod's adminhelp: a listener opens the guide in game.
    RegConsoleCmd("sm_menu", CommandRenownScreen, "Open the Renown menu");
    RegConsoleCmd("sm_live", CommandRenownScreen, "Renown: this match");
    RegConsoleCmd("sm_match", CommandRenownScreen, "Renown: this match");
    RegConsoleCmd("sm_heads", CommandRenownScreen, "Renown: this match, with the robot heads in your sack");
    RegConsoleCmd("sm_robots", CommandRenownScreen, "Renown: this match, with the robots you met since you joined");
    RegConsoleCmd("sm_robot", CommandRenownScreen, "Renown: this match, with the robots you met since you joined");
    RegConsoleCmd("sm_perks", CommandRenownScreen, "Renown: this match, with your Gauntlet perks");
    RegConsoleCmd("sm_stats", CommandRenownScreen, "Renown: my stats");
    RegConsoleCmd("sm_contracts", CommandRenownScreen, "Renown: contracts, daily orders and weekly operations");
    RegConsoleCmd("sm_contract", CommandRenownScreen, "Renown: contracts, daily orders and weekly operations");
    RegConsoleCmd("sm_records", CommandRenownScreen, "Renown: this mission's record, top times, your best and splits");
    RegConsoleCmd("sm_pr", CommandRenownTimerPersonalBest, "Show your personal best on this mission, like !pb");
    RegConsoleCmd("sm_tokens", CommandRenownScreen, "Renown: class and weapon tokens, crafting");
    RegConsoleCmd("sm_spells", CommandRenownScreen, "Renown: equip a spell");
    RegConsoleCmd("sm_armory", CommandRenownScreen, "Renown: the Free armory, spend Australium bars");
    // The boards, the Shop, the season pass and My merc answer to every word
    // the menu knows them by (menu.inc): !rank, !lb, !shop, !pass, !merc.
    RegisterRenownScreenWords(RenownScreen_Armory, 1, "Renown: the Free armory, spend Australium bars");
    RegisterRenownScreenWords(RenownScreen_Ranks, 0, "Renown: ranks and boards");
    RegisterRenownScreenWords(RenownScreen_MyRank, 0, "Renown: your levels and your places on the boards");
    RegisterRenownScreenWords(RenownScreen_SeasonBoard, 0, "Renown: the top mercs this season");
    RegisterRenownScreenWords(RenownScreen_CareerBoard, 0, "Renown: the top mercs of all time");
    RegisterRenownScreenWords(RenownScreen_Nations, 0, "Renown: the top nations");
    RegisterRenownScreenWords(RenownScreen_Shop, 0, "Renown: spells, the Free armory and the Mann Co. Store");
    RegisterRenownScreenWords(RenownScreen_Store, 0, "Renown: the Mann Co. Store, on renown.tf");
    RegisterRenownScreenWords(RenownScreen_Pass, 0, "Renown: your season pass");
    RegisterRenownScreenWords(RenownScreen_Merc, 0, "Renown: your stats, class mastery, tokens and coins");
    RegConsoleCmd("sm_settings", CommandRenownScreen, "Renown: run timer, side panel, robot markers and trail");
    RegConsoleCmd("sm_setting", CommandRenownScreen, "Renown: run timer, side panel, robot markers and trail");
    RegConsoleCmd("sm_site", CommandRenownScreen, "Renown: open renown.tf");
    RegConsoleCmd("sm_achievements", CommandRenownScreen, "Renown: your achievement coins, on renown.tf");
    AddCommandListener(Listener_RenownHelp, "sm_help");
    RegConsoleCmd("sm_renown_portal", CommandRenownPortal, "Open the Renown web portal in the MOTD");
    RegConsoleCmd("sm_renown_stats", CommandRenownStats, "Show server-side Renown statistics");
    RegConsoleCmd("sm_renown_craft", CommandCraftToken, "Craft a tiered class or weapon token");
    RegConsoleCmd("sm_renown_upgrade", CommandUpgradeWeapon, "Slot a permanent class or weapon token");
    RegConsoleCmd("sm_renown_spell", CommandEquipSpell, "Equip exactly one owned Halloween spell type");
    RegConsoleCmd("sm_renown_spellshop", CommandSpellShop, "Show the weapon imprints for Australium bars");
    RegConsoleCmd("sm_renown_buy_spell", CommandBuySpell, "Buy a spell or a weapon imprint with Australium bars");
    // One admin command for the mode (playlist_notices.inc); sm_renown_playlist
    // is the same command under its old name.
    RegAdminCmd("sm_renown_mode", CommandRenownPlaylistSwitch, ADMFLAG_CHANGEMAP, "Switch the server's mode and reload: sm_renown_mode <missions|expeditions|blitz|elite|raid|escort|invasion|gauntlet|aot|default|off>");
#if defined RENOWN_TESTS
    RegAdminCmd("sm_renown_test_mode", CommandRenownTestMode, ADMFLAG_ROOT, "Test builds only: rift, expedition or aot on the current map, no reload");
#endif
    RegAdminCmd("sm_renown_start", CommandStartRun, ADMFLAG_GENERIC, "Start a Renown run");
    RegAdminCmd("sm_renown_sync", CommandSync, ADMFLAG_GENERIC, "Flush SQLite and sync connected players");
    RegAdminCmd("sm_renown_contracts_reload", CommandReloadContracts, ADMFLAG_CONFIG, "Reload contracts from the server-side store");
    RegisterRenownNavCommands();
    RegisterRenownPlaylistCommands();
}

// True for a merc on a team. Anyone else is told what to do, so no command
// stays silent (#902).
bool IsRenownPlayerOrTold(int client, const char[] command)
{
    if (IsRenownPlayer(client))
    {
        return true;
    }
    if (client == 0)
    {
        RenownReply(client, "This only works in game");
        return false;
    }
    RenownReply(client, "Pick a team first, then type {cmd}%s{reset}", command);
    return false;
}

public Action CommandRenownMenu(int client, int args)
{
    if (client == 0)
    {
        RenownReply(client, "The menu only opens in game");
        return Plugin_Handled;
    }
    if (!IsRenownPlayerOrTold(client, "!renown"))
    {
        return Plugin_Handled;
    }
    // !renown contracts opens Contracts, like !contracts.
    if (args >= 1)
    {
        char word[32];
        GetCmdArg(1, word, sizeof(word));
        // !renown bars, like !bars.
        if (StrEqual(word, "bars", false))
        {
            ShowRenownHelpTopic(client, FindRenownHelpTopic("bars"));
            return Plugin_Handled;
        }
        ShowRenownScreen(client, FindRenownScreen(word));
        return Plugin_Handled;
    }
    ShowRenownMainMenu(client);
    return Plugin_Handled;
}

// !bars: the balance and how bars are earned, the guide's bars page.
public Action CommandRenownBars(int client, int args)
{
    if (client == 0)
    {
        RenownReply(client, "Australium bars show in game only");
        return Plugin_Handled;
    }
    if (!IsRenownPlayerOrTold(client, "!bars"))
    {
        return Plugin_Handled;
    }
    ShowRenownHelpTopic(client, FindRenownHelpTopic("bars"));
    return Plugin_Handled;
}

public Action CommandRenownPortal(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!renown_portal")) return Plugin_Handled;
    OpenRenownPortal(client);
    return Plugin_Handled;
}

void FormatRenownPlayTime(int seconds, char[] buffer, int maxlen)
{
    if (seconds < 0) seconds = 0;
    FormatEx(buffer, maxlen, "%dh %02dm", seconds / 3600, (seconds / 60) % 60);
}

// In game it opens My stats, as !stats does; the console copy stays for
// anyone who wants it in text.
public Action CommandRenownStats(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!renown_stats")) return Plugin_Handled;
    ShowRenownRecordPanel(client);
    EnsureWeeklyBoostPeriod(client);
    char played[32];
    FormatRenownPlayTime(g_Stats[client][Stat_TimePlayedSeconds], played, sizeof(played));
    RenownConsole(client, "Career level %d (%d XP). Season level %d (%d XP). From teammates %d XP", GetCareerLevel(client), GetRenownCareerXp(client), GetSeasonLevel(client), GetRenownSeasonXp(client), GetCookieInt(client, g_CookieTeamSupportXp));
    RenownConsole(client, "Kills %d, deaths %d, damage %d, healing %d, credits %d, waves %d", g_Stats[client][Stat_Kills], g_Stats[client][Stat_Deaths], g_Stats[client][Stat_Damage], g_Stats[client][Stat_Healing], g_Stats[client][Stat_CreditsCollected], g_Stats[client][Stat_WavesCleared]);
    RenownConsole(client, "Played %s. Best wave %d. Missions %d. Stars %d. 2x bank %d of %d used", played, g_Stats[client][Stat_BestWave], g_Stats[client][Stat_MissionsCompleted], g_Stats[client][Stat_DucksEarned], g_WeeklyBoostConsumed[client], RENOWN_WEEKLY_BOOST_CAP);
    RenownConsole(client, "Extractions %d. Banked %d XP, best haul %d XP", g_Stats[client][Stat_Extractions], g_Stats[client][Stat_HaulBanked], g_Stats[client][Stat_BestHaul]);
    int bars = GetRenownBars(client);
    if (bars >= 0)
    {
        RenownConsole(client, "Tokens %d. Australium bars %d", CountPlayerTokens(client), bars);
    }
    else
    {
        RenownConsole(client, "Tokens %d. Australium bars not loaded yet", CountPlayerTokens(client));
    }
    return Plugin_Handled;
}

#if defined RENOWN_TESTS
// The plugin self-test puts an entry's mode back on the current map without
// a reload or a playlist. Admins use sm_renown_mode, which always reloads.
public Action CommandRenownTestMode(int client, int args)
{
    char mode[32]; GetCmdArg(1, mode, sizeof(mode));
    TrimString(mode);
    LowercaseRenownString(mode);
    RenownMode previous = g_Mode;
    if (!SetModeFromString(mode)) { RenownReply(client, "{error}Unknown mode{reset}, pick rift, expedition or aot"); return Plugin_Handled; }
    // Another mode is another mission: between waves on an MvM map it starts
    // a new run, with no upgrades or cash from the old one (modes.inc).
    if (g_Mode != previous && ResetRenownMvmMission("a mode switch"))
    {
        StartRenownRun();
    }
    RenownReply(client, "Mode set to {value}%s{reset}", GetModeDisplayName());
    return Plugin_Handled;
}
#endif

public Action CommandStartRun(int client, int args)
{
    // A new run is a new mission: no upgrades or cash from the last one.
    if (!IsRenownMvmResetPending())
    {
        ResetRenownMvmMission("a new run");
    }
    StartRenownRun();
    LogAction(client, -1, "\"%L\" started a Renown run", client);
    RenownReply(client, "Started a {value}%s{reset}", GetModeDisplayName());
    return Plugin_Handled;
}
public Action CommandSync(int client, int args) { FlushAllPlayers(); LogAction(client, -1, "\"%L\" saved and synced all players", client); RenownReply(client, "Saved all players, sync queued"); return Plugin_Handled; }
public Action CommandReloadContracts(int client, int args) { LoadContracts(); RegisterContractEventHooks(); LogAction(client, -1, "\"%L\" reloaded the contracts", client); RenownReply(client, "Loaded {value}%d{reset} contracts", g_ContractCount); return Plugin_Handled; }
