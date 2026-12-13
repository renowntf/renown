#if defined _RENOWN_MENU_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_INCLUDED

// The !renown menu, named as on renown.tf: Live match (the /live page),
// My stats (Stats > My stats), Contracts, Free armory (the Store's Spells
// shelf says "Buy in game: !renown > Free armory"), How it works (the
// in-game guide, also !guide) and Open renown.tf.
// Every screen is rebuilt from live state when it opens,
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
    menu.AddItem("operation", "Live match");
    if (GetConfiguredRenownPlaylist() >= 0)
    {
        menu.AddItem("playlist", "Playlist");
    }
    menu.AddItem("record", "My stats");
    menu.AddItem("contracts", "Contracts");
    menu.AddItem("tokens", "Tokens");
    menu.AddItem("spells", "Spells");
    menu.AddItem("armory", "Free armory");
    menu.AddItem("help", "How it works");
    menu.AddItem("portal", "Open renown.tf");
    // Up to 9 items: keep them on one page, with Exit on 0.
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
    else if (StrEqual(info, "help"))
    {
        ShowRenownHelpMenu(client);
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
    panel.SetTitle("Live match");
    DrawRenownPanelLine(panel, "Mode: %s", GetModeDisplayName());
    DrawRenownPanelLine(panel, "Map: %s", g_CurrentMap);
    DrawRenownPanelLine(panel, "Mission: %s", g_CurrentMission[0] != '\0' ? g_CurrentMission : "not set yet");
    if (g_Wave < 1)
    {
        panel.DrawText("Wave: not started");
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
    panel.SetTitle("My stats");
    DrawRenownPanelLine(panel, "Career level %d, %d XP", GetCareerLevel(client), GetCookieInt(client, g_CookieCareerXp));
    DrawRenownPanelLine(panel, "Season level %d, %d XP", GetSeasonLevel(client), GetCookieInt(client, g_CookieSeasonXp));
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
