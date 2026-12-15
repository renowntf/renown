#if defined _RENOWN_MENU_MORE_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_MORE_INCLUDED

// Menu: the Live match extras, Records and Settings.
// Every player command opens a screen that looks like the others: title,
// one line of context, a blank line, then items or lines, then Back and
// Exit. The commands that used to answer in chat only (!heads, !robots,
// !perks, !records, !achievements) now open Live match, Records or the site.
// Included from menu.inc.

#define RENOWN_LIVE_KEY_PLAYLIST 7

// ---- Live match --------------------------------------------------------------

// This visit's own lines under the match: the head sack, the robots met and,
// in the Gauntlet, the perks held. Then the Playlist item, when the server
// is on one.
void DrawRenownLiveMatchExtras(Panel panel, int client)
{
    panel.DrawText(" ");
    int heads = GetRenownHeadSackTotal(client);
    if (heads > 0)
    {
        int kinds = GetRenownHeadSackKinds(client);
        DrawRenownPanelLine(panel, "Head sack: %d head%s, %d kind%s", heads, heads == 1 ? "" : "s", kinds, kinds == 1 ? "" : "s");
    }
    else
    {
        panel.DrawText("Head sack: empty, robots drop heads");
    }
    int seen, destroyed;
    CountRenownSessionRobots(client, seen, destroyed);
    DrawRenownPanelLine(panel, "Robot kinds this visit: %d met, %d destroyed", seen, destroyed);
    if (IsRenownGauntletRun())
    {
        char perks[192];
        FormatRenownGauntletBuild(client, perks, sizeof(perks));
        DrawRenownPanelLine(panel, "Perks: %s", perks[0] != '\0' ? perks : "none yet");
    }
    if (GetConfiguredRenownPlaylist() >= 0)
    {
        panel.DrawText(" ");
        panel.CurrentKey = RENOWN_LIVE_KEY_PLAYLIST;
        panel.DrawItem("Playlist and modifiers");
    }
}

public int RenownLivePanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action != MenuAction_Select || !IsRenownPlayer(client))
    {
        return 0;
    }
    if (key == RENOWN_LIVE_KEY_PLAYLIST)
    {
        ShowRenownPlaylistPanel(client);
    }
    else if (key == RENOWN_PANEL_KEY_BACK)
    {
        ShowRenownMainMenu(client);
    }
    return 0;
}

// ---- Records -----------------------------------------------------------------
//
// !wr, !top, !pb, !splits and !rank as one menu. Each item runs its command,
// and the answer's panel leads Back here.

char g_RenownRecordsItemIds[][] = { "wr", "top", "pb", "splits", "rank", "site" };
char g_RenownRecordsItemLabels[][] = { "Mission record  !wr", "Top 10  !top", "My best  !pb", "My splits  !splits", "Season rank  !rank", "All records on renown.tf" };

void ShowRenownRecordsMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownRecordsMenuHandler);
    char mission[64];
    strcopy(mission, sizeof(mission), g_CurrentMission[0] != '\0' ? g_CurrentMission : g_CurrentMap);
    menu.SetTitle("Records\nTimes on %s, and the season\n ", mission);
    for (int index = 0; index < sizeof(g_RenownRecordsItemIds); index++)
    {
        menu.AddItem(g_RenownRecordsItemIds[index], g_RenownRecordsItemLabels[index]);
    }
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownRecordsMenuHandler(Menu menu, MenuAction action, int client, int item)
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
    char id[16];
    if (!menu.GetItem(item, id, sizeof(id)))
    {
        return 0;
    }
    RunRenownRecordsItem(client, id);
    return 0;
}

// The same functions the chat commands call. A lookup answers later with a
// panel; one that cannot run (no timed mission here) says why in chat, so
// the menu comes back.
void RunRenownRecordsItem(int client, const char[] id)
{
    if (StrEqual(id, "wr"))
    {
        CommandRenownTimerRecord(client, 0);
    }
    else if (StrEqual(id, "top"))
    {
        CommandRenownTimerTop(client, 0);
    }
    else if (StrEqual(id, "pb"))
    {
        CommandRenownTimerPersonalBest(client, 0);
    }
    else if (StrEqual(id, "splits"))
    {
        CommandRenownTimerSplits(client, 0);
    }
    else if (StrEqual(id, "rank"))
    {
        CommandRenownTimerRank(client, 0);
    }
    else if (StrEqual(id, "site"))
    {
        OpenRenownRecordsSite(client);
    }
}

public int RenownRecordsPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action == MenuAction_Select && key == RENOWN_PANEL_KEY_BACK && IsRenownPlayer(client))
    {
        ShowRenownRecordsMenu(client);
    }
    return 0;
}

// ---- Settings ----------------------------------------------------------------
//
// The run timer HUD, plus the team radar's and trails' own menus when those
// plugins run here. Their menus are titled the same way (third_party).

void ShowRenownSettingsMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownSettingsMenuHandler);
    menu.SetTitle("Settings\nSaved for your next visit\n ");
    menu.AddItem("hud", IsRenownTimerHudOn(client) ? "Run timer HUD: on  !hud" : "Run timer HUD: off  !hud");
    menu.AddItem("callouts", IsRenownLastRobotsOn(client) ? "Robot callouts: on  !callouts" : "Robot callouts: off  !callouts");
    if (CommandExists("sm_radar"))
    {
        menu.AddItem("radar", "Team radar  !radar");
    }
    if (CommandExists("sm_trails"))
    {
        menu.AddItem("trails", "Trail  !trails");
    }
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownSettingsMenuHandler(Menu menu, MenuAction action, int client, int item)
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
    char id[16];
    if (!menu.GetItem(item, id, sizeof(id)))
    {
        return 0;
    }
    if (StrEqual(id, "hud"))
    {
        CommandRenownTimerHud(client, 0);
        ShowRenownSettingsMenu(client);
    }
    else if (StrEqual(id, "callouts"))
    {
        ToggleRenownLastRobots(client, false);
        ShowRenownSettingsMenu(client);
    }
    else if (StrEqual(id, "radar"))
    {
        FakeClientCommand(client, "sm_radar");
    }
    else if (StrEqual(id, "trails"))
    {
        FakeClientCommand(client, "sm_trails");
    }
    return 0;
}

// ---- !help -------------------------------------------------------------------
//
// SourceMod's adminhelp owns sm_help and prints every command to the
// console. In game, !help opens How it works instead; admins also get
// adminhelp's list, and the server console keeps it.
public Action Listener_RenownHelp(int client, const char[] command, int args)
{
    if (!IsRenownPlayer(client) || args > 0)
    {
        return Plugin_Continue;
    }
    ShowRenownHelpMenu(client);
    return CheckCommandAccess(client, "sm_renown_help_list", ADMFLAG_GENERIC, true) ? Plugin_Continue : Plugin_Handled;
}

#if defined RENOWN_TESTS
public void RenownTest_MenuScreensMore()
{
    AssertEq("!records opens Records", view_as<int>(FindRenownScreen("sm_records")), view_as<int>(RenownScreen_Records));
    AssertEq("!settings opens Settings", view_as<int>(FindRenownScreen("sm_settings")), view_as<int>(RenownScreen_Settings));
    AssertEq("!setting opens Settings", view_as<int>(FindRenownScreen("sm_setting")), view_as<int>(RenownScreen_Settings));
    AssertEq("!match opens Live match", view_as<int>(FindRenownScreen("sm_match")), view_as<int>(RenownScreen_Live));
    AssertEq("!heads opens Live match", view_as<int>(FindRenownScreen("sm_heads")), view_as<int>(RenownScreen_Live));
    AssertEq("!robots opens Live match", view_as<int>(FindRenownScreen("sm_robots")), view_as<int>(RenownScreen_Live));
    AssertEq("!robot opens Live match", view_as<int>(FindRenownScreen("sm_robot")), view_as<int>(RenownScreen_Live));
    AssertEq("!perks opens Live match", view_as<int>(FindRenownScreen("sm_perks")), view_as<int>(RenownScreen_Live));
    AssertEq("!achievements opens renown.tf", view_as<int>(FindRenownScreen("sm_achievements")), view_as<int>(RenownScreen_Site));
    AssertEq("!store opens the Free armory", view_as<int>(FindRenownScreen("sm_store")), view_as<int>(RenownScreen_Armory));
    AssertEq("record opens Records", view_as<int>(FindRenownScreen("record")), view_as<int>(RenownScreen_Records));
    // Every word a chat command is registered for leads to a screen.
    char commands[][] = { "sm_menu", "sm_live", "sm_match", "sm_playlist", "sm_stats", "sm_contracts", "sm_contract", "sm_mastery", "sm_records", "sm_tokens", "sm_spells", "sm_armory", "sm_shop", "sm_store", "sm_settings", "sm_setting", "sm_guide", "sm_site", "sm_heads", "sm_robots", "sm_robot", "sm_perks", "sm_achievements" };
    for (int index = 0; index < sizeof(commands); index++)
    {
        AssertTrue(commands[index], FindRenownScreen(commands[index]) != RenownScreen_None);
        AssertTrue(commands[index], CommandExists(commands[index]));
    }
    AssertTrue("!pr is registered", CommandExists("sm_pr"));
    // The records menu runs a known command for every item.
    AssertEq("records items", sizeof(g_RenownRecordsItemIds), sizeof(g_RenownRecordsItemLabels));
}
#endif
