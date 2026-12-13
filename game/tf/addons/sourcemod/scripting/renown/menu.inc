#if defined _RENOWN_MENU_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_INCLUDED

// The !renown menu, named as on renown.tf: Live match (the /live page),
// My stats (Stats > My stats), Contracts, Records, Tokens, Spells, Free
// armory (the Store's Spells shelf says "Buy in game: !armory"), Settings
// and How it works (the in-game guide, also !guide, which ends with Open
// renown.tf). Each screen also has its own chat command, named as below,
// and every player command opens a screen: none answers in chat alone.
// Every screen is rebuilt from live state when it opens,
// every select handler re-checks the player and the balance before acting,
// and every action goes through the same function as its console command.

#define RENOWN_PANEL_KEY_BACK 8
#define RENOWN_PANEL_KEY_EXIT 10

int g_RenownContractsMenuFirst[MAXPLAYERS + 1];

// ---- Screens ----------------------------------------------------------------
//
// Every screen has one name, the same in three places: the menu item's info,
// its chat command (!contracts) and the word after !renown (!renown contracts).
// The extra words are what people try first; they lead to the same screen.

enum RenownScreen
{
    RenownScreen_None = -1,
    RenownScreen_Menu = 0,
    RenownScreen_Live,
    RenownScreen_Playlist,
    RenownScreen_Stats,
    RenownScreen_Contracts,
    RenownScreen_Mastery,
    RenownScreen_Tokens,
    RenownScreen_Spells,
    RenownScreen_Armory,
    RenownScreen_Guide,
    RenownScreen_Site,
    RenownScreen_Records,
    RenownScreen_Settings
};

#define RENOWN_SCREEN_COUNT 13
#define RENOWN_SCREEN_MAX_WORDS 12

// Screen ids first, then the other words for it, split by "|".
char g_RenownScreenWords[RENOWN_SCREEN_COUNT][] = {
    "renown|menu",
    // Heads in the sack, robots met and Gauntlet perks are this match's, so
    // they are lines of Live match (menu_more.inc), not screens of their own.
    "live|match|operation|now|heads|sack|robots|robot|perks",
    "playlist|modifiers|modifier|rotation|next",
    "stats|mystats|me|career",
    "contracts|contract|orders|dailies|weeklies",
    "mastery|masteries",
    "tokens|token|craft",
    "spells|spell",
    "armory|armoury|shop|spellshop|shards|store",
    "guide|help|commands|how",
    // Coins and achievements live on the site.
    "site|web|portal|achievements|achievement|coins",
    "records|record|leaderboard|leaderboards|times",
    "settings|setting|options|prefs"
};

// The screen a word names, with or without "sm_" and "!", any case.
RenownScreen FindRenownScreen(const char[] word)
{
    char name[32];
    int start = 0;
    if (word[0] == '!' || word[0] == '/')
    {
        start = 1;
    }
    if (strncmp(word[start], "sm_", 3, false) == 0)
    {
        start += 3;
    }
    strcopy(name, sizeof(name), word[start]);
    TrimString(name);
    if (name[0] == '\0')
    {
        return RenownScreen_None;
    }
    char words[RENOWN_SCREEN_MAX_WORDS][24];
    for (int screen = 0; screen < RENOWN_SCREEN_COUNT; screen++)
    {
        int count = ExplodeString(g_RenownScreenWords[screen], "|", words, sizeof(words), sizeof(words[]));
        for (int index = 0; index < count; index++)
        {
            if (StrEqual(name, words[index], false))
            {
                return view_as<RenownScreen>(screen);
            }
        }
    }
    return RenownScreen_None;
}

// The id a menu item carries: the first word of its screen.
void GetRenownScreenId(RenownScreen screen, char[] buffer, int maxlen)
{
    char words[RENOWN_SCREEN_MAX_WORDS][24];
    ExplodeString(g_RenownScreenWords[view_as<int>(screen)], "|", words, sizeof(words), sizeof(words[]));
    strcopy(buffer, maxlen, words[0]);
}

void AddRenownScreenItem(Menu menu, RenownScreen screen, const char[] label)
{
    char id[24];
    GetRenownScreenId(screen, id, sizeof(id));
    menu.AddItem(id, label);
}

void ShowRenownScreen(int client, RenownScreen screen)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    switch (screen)
    {
        case RenownScreen_Live: ShowRenownOperationPanel(client);
        case RenownScreen_Playlist: ShowRenownPlaylistPanel(client);
        case RenownScreen_Stats: ShowRenownRecordPanel(client);
        case RenownScreen_Contracts: ShowRenownContractsMenu(client, 0);
        case RenownScreen_Mastery:
        {
            // Its Back leads to Contracts, from the top.
            g_RenownContractsMenuFirst[client] = 0;
            ShowRenownMasteryPanel(client);
        }
        case RenownScreen_Tokens: ShowRenownTokensMenu(client);
        case RenownScreen_Spells: ShowRenownSpellsMenu(client, 0);
        case RenownScreen_Armory: ShowRenownArmoryMenu(client, 0);
        case RenownScreen_Guide: ShowRenownHelpMenu(client);
        case RenownScreen_Site: OpenRenownPortal(client);
        case RenownScreen_Records: ShowRenownRecordsMenu(client);
        case RenownScreen_Settings: ShowRenownSettingsMenu(client);
        default: ShowRenownMainMenu(client);
    }
}

// !live, !stats, !contracts and the rest: the command's own name picks the
// screen, so each one opens exactly what its menu item opens.
public Action CommandRenownScreen(int client, int args)
{
    if (client == 0)
    {
        RenownReply(client, "Menus only open in game");
        return Plugin_Handled;
    }
    if (!IsRenownPlayer(client))
    {
        RenownReply(client, "Pick a team first, then type {cmd}!renown{reset}");
        return Plugin_Handled;
    }
    char command[32];
    GetCmdArg(0, command, sizeof(command));
    ShowRenownScreen(client, FindRenownScreen(command));
    return Plugin_Handled;
}

// Every read-only screen starts the same way: its name, one line of
// context, then a blank line, like the menus and the records panels.
void SetRenownPanelHead(Panel panel, const char[] title, const char[] format, any ...)
{
    char context[192];
    VFormat(context, sizeof(context), format, 4);
    char head[256];
    if (context[0] == '\0')
    {
        FormatEx(head, sizeof(head), "%s\n ", title);
    }
    else
    {
        FormatEx(head, sizeof(head), "%s\n%s\n ", title, context);
    }
    panel.SetTitle(head);
}

void ShowRenownMainMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownMainMenuHandler);
    menu.SetTitle("Renown\n%s on %s\n ", GetModeDisplayName(), g_CurrentMap);
    // Playlist is an item of Live match, Open renown.tf the last item of How
    // it works, so the nine fit on one page.
    AddRenownScreenItem(menu, RenownScreen_Live, "Live match");
    AddRenownScreenItem(menu, RenownScreen_Stats, "My stats");
    AddRenownScreenItem(menu, RenownScreen_Contracts, "Contracts");
    AddRenownScreenItem(menu, RenownScreen_Records, "Records");
    AddRenownScreenItem(menu, RenownScreen_Tokens, "Tokens");
    AddRenownScreenItem(menu, RenownScreen_Spells, "Spells");
    AddRenownScreenItem(menu, RenownScreen_Armory, "Free armory");
    AddRenownScreenItem(menu, RenownScreen_Settings, "Settings");
    AddRenownScreenItem(menu, RenownScreen_Guide, "How it works");
    // Nine items: keep them on one page, with Exit on 0.
    menu.Pagination = MENU_NO_PAGINATION;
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
    char info[24];
    if (menu.GetItem(item, info, sizeof(info)))
    {
        ShowRenownScreen(client, FindRenownScreen(info));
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
    SetRenownPanelHead(panel, "Live match", "%s on %s", GetModeDisplayName(), g_CurrentMap);
    DrawRenownPanelLine(panel, "Mission: %s", g_CurrentMission[0] != '\0' ? g_CurrentMission : "not set yet");
    if (g_Wave < 1)
    {
        panel.DrawText(IsRenownOneWaveRun() ? "Robots: not here yet" : "Wave: not started");
    }
    else if (IsRenownOneWaveRun())
    {
        char played[16];
        FormatRenownOneWaveTime(GetRenownSessionSeconds(client), played, sizeof(played));
        DrawRenownPanelLine(panel, "Threat: %d of %d, one endless wave", GetRenownThreat(), GetRenownThreatCeilingNow());
        DrawRenownPanelLine(panel, "Your session: %s in, %d star%s", played, GetRenownSessionStars(client), GetRenownSessionStars(client) == 1 ? "" : "s");
    }
    else if (g_Mode == Mode_Expedition)
    {
        DrawRenownPanelLine(panel, "Threat: %d of %d, no end", GetRenownThreat(), GetRenownThreatCeilingNow());
        DrawRenownPanelLine(panel, "Your session: %d wave%s, %d star%s", GetRenownSessionWaves(client), GetRenownSessionWaves(client) == 1 ? "" : "s", GetRenownSessionStars(client), GetRenownSessionStars(client) == 1 ? "" : "s");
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
            panel.DrawText(IsRenownOneWaveRun() ? "Extraction: opens in a moment" : "Extraction: opens when the next wave starts");
        }
        else if (IsRenownOneWaveRun())
        {
            panel.DrawText(GetRenownExtractionWavesLeft() == 1 ? "Extraction: soon" : "Extraction: later");
        }
        else
        {
            int extractionWaves = GetRenownExtractionWavesLeft();
            DrawRenownPanelLine(panel, "Extraction: in %d wave%s", extractionWaves, extractionWaves == 1 ? "" : "s");
        }
    }
    // The surge event on every server, or the next one (surges.inc).
    char surge[96];
    if (FormatRenownSurgeLine(surge, sizeof(surge)))
    {
        panel.DrawText(surge);
    }
    DrawRenownLiveMatchExtras(panel, client);
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownLivePanelHandler, MENU_TIME_FOREVER);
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
    if (configured < 0)
    {
        SetRenownPanelHead(panel, "Playlist", "%s on %s", GetModeDisplayName(), g_CurrentMap);
        panel.DrawText("This server is not on a playlist");
    }
    else if (!g_PlaylistActive)
    {
        SetRenownPanelHead(panel, "Playlist", "%s", g_RenownPlaylistLabels[configured]);
        panel.DrawText("Schedule offline: plain rules on this map");
    }
    else
    {
        char current[192];
        GetRenownPlaylistCurrentLabel(current, sizeof(current));
        SetRenownPanelHead(panel, "Playlist", "%s", g_RenownPlaylistLabels[g_Playlist.playlist]);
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
            panel.DrawText("No modifiers this window");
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
    SetRenownPanelHead(panel, "My stats", "Career level %d, season level %d", GetCareerLevel(client), GetSeasonLevel(client));
    DrawRenownPanelLine(panel, "Career XP %d, season XP %d", GetCookieInt(client, g_CookieCareerXp), GetCookieInt(client, g_CookieSeasonXp));
    DrawRenownPanelLine(panel, "From teammates' pickups %d XP", GetCookieInt(client, g_CookieTeamSupportXp));
    panel.DrawText(" ");
    DrawRenownPanelLine(panel, "Kills %d, deaths %d, assists %d", g_Stats[client][Stat_Kills], g_Stats[client][Stat_Deaths], g_Stats[client][Stat_Assists]);
    DrawRenownPanelLine(panel, "Damage %d, healing %d", g_Stats[client][Stat_Damage], g_Stats[client][Stat_Healing]);
    DrawRenownPanelLine(panel, "Credits %d, revives %d", g_Stats[client][Stat_CreditsCollected], g_Stats[client][Stat_Revives]);
    DrawRenownPanelLine(panel, "Waves %d, best wave %d", g_Stats[client][Stat_WavesCleared], g_Stats[client][Stat_BestWave]);
    DrawRenownPanelLine(panel, "Missions %d, stars %d", g_Stats[client][Stat_MissionsCompleted], g_Stats[client][Stat_DucksEarned]);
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

#include "renown/menu_contracts.inc"

#include "renown/menu_tokens.inc"

#include "renown/menu_shop.inc"
#include "renown/menu_help.inc"
#include "renown/menu_more.inc"

#if defined RENOWN_TESTS
public void RenownTest_MenuScreens()
{
    AssertEq("!contracts opens Contracts", view_as<int>(FindRenownScreen("sm_contracts")), view_as<int>(RenownScreen_Contracts));
    AssertEq("!contract opens Contracts", view_as<int>(FindRenownScreen("sm_contract")), view_as<int>(RenownScreen_Contracts));
    AssertEq("!renown contracts opens Contracts", view_as<int>(FindRenownScreen("Contracts")), view_as<int>(RenownScreen_Contracts));
    AssertEq("!stats opens My stats", view_as<int>(FindRenownScreen("sm_stats")), view_as<int>(RenownScreen_Stats));
    AssertEq("!shop opens the Free armory", view_as<int>(FindRenownScreen("!shop")), view_as<int>(RenownScreen_Armory));
    AssertEq("!help opens the guide", view_as<int>(FindRenownScreen("help")), view_as<int>(RenownScreen_Guide));
    AssertEq("!mastery opens Class mastery", view_as<int>(FindRenownScreen("sm_mastery")), view_as<int>(RenownScreen_Mastery));
    AssertEq("!menu opens the menu", view_as<int>(FindRenownScreen("sm_menu")), view_as<int>(RenownScreen_Menu));
    AssertEq("unknown word", view_as<int>(FindRenownScreen("pierogi")), view_as<int>(RenownScreen_None));
    AssertEq("empty word", view_as<int>(FindRenownScreen("")), view_as<int>(RenownScreen_None));
    // Every menu item's id leads back to its own screen.
    char id[24];
    for (int screen = 0; screen < RENOWN_SCREEN_COUNT; screen++)
    {
        GetRenownScreenId(view_as<RenownScreen>(screen), id, sizeof(id));
        AssertEq(id, view_as<int>(FindRenownScreen(id)), screen);
    }
}
#endif
