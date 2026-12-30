#if defined _RENOWN_MENU_MORE_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_MORE_INCLUDED

// Menu: the Live match extras, This mission, and Settings and help.
// Every player command opens a screen that looks like the others: title,
// one line of context, a blank line, then items or lines, then Back and
// Exit. The commands that used to answer in chat only (!heads, !robots,
// !perks, !records, !achievements) now open Live match, This mission or the
// site.
// Included from menu.inc.

#define RENOWN_LIVE_KEY_PLAYLIST 7
// The most bytes of perk names on Live match, so Back and Exit still fit.
#define RENOWN_LIVE_PERK_BYTES 160

// ---- Live match --------------------------------------------------------------

// Ends a long "a, b, c" list on a whole item: "a, b and 3 more".
void CutRenownMenuList(char[] list, int maxlen, int maxBytes)
{
    if (strlen(list) <= maxBytes)
    {
        return;
    }
    int cut = -1, more = 0;
    for (int index = 0; list[index] != '\0'; index++)
    {
        if (list[index] != ',')
        {
            continue;
        }
        // Room for " and 99 more".
        if (index <= maxBytes - 12)
        {
            cut = index;
            more = 0;
        }
        more++;
    }
    if (cut >= 0)
    {
        FormatEx(list[cut], maxlen - cut, " and %d more", more);
    }
}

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
        char perks[512];
        FormatRenownGauntletBuild(client, perks, sizeof(perks));
        CutRenownMenuList(perks, sizeof(perks), RENOWN_LIVE_PERK_BYTES);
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

// ---- This mission ------------------------------------------------------------
//
// !records: !wr, !top, !pb and !splits as one menu. Each item runs its
// command, and the answer's panel leads Back here.

char g_RenownRecordsItemIds[][] = { "wr", "top", "pb", "splits" };
char g_RenownRecordsItemLabels[][] = { "Mission record  !wr", "Top 10  !top", "My best  !pb", "My splits  !splits" };

void ShowRenownRecordsMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownRecordsMenuHandler);
    char mission[96];
    GetRenownTimerTitle(mission, sizeof(mission));
    menu.SetTitle("Ranks and boards > This mission\n%s\n \n", mission);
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
            ShowRenownRanksMenu(client);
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
    // The menu comes back first: the answer's panel then takes its place. The
    // commands answer where they were typed, and a menu item counts as the
    // console, which gets no panel, so ask for the chat.
    ShowRenownRecordsMenu(client);
    ReplySource source = SetCmdReplySource(SM_REPLY_TO_CHAT);
    RunRenownRecordsItem(client, id);
    SetCmdReplySource(source);
    return 0;
}

// The same functions the chat commands call. A lookup answers later with a
// panel; one that cannot run (no timed mission here) says why in chat, and
// the menu stays.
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
}

public int RenownRecordsPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action == MenuAction_Select && key == RENOWN_PANEL_KEY_BACK && IsRenownPlayer(client))
    {
        ShowRenownRecordsMenu(client);
    }
    return 0;
}

// ---- Settings and help -------------------------------------------------------
//
// The run timer, its side panel, robot markers and arrows, plus the trails' own menu when that
// plugin runs here (titled the same way, third_party), then the guide and
// the site.

void ShowRenownSettingsMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownSettingsMenuHandler);
    menu.SetTitle("Settings and help\nSettings are saved for your next visit\n \n");
    menu.AddItem("hud", IsRenownTimerHudOn(client) ? "Run timer: on  !hud" : "Run timer: off  !hud");
    menu.AddItem("panel", IsRenownTimerSideOn(client) ? "Side panel, stars and records: on  !panel" : "Side panel, stars and records: off  !panel");
    menu.AddItem("callouts", IsRenownLastRobotsOn(client) ? "Robot markers: on  !markers" : "Robot markers: off  !markers");
    menu.AddItem("arrows", IsRenownArrowsOn(client) ? "Arrows to the objective: on  !arrows" : "Arrows to the objective: off  !arrows");
    if (CommandExists("sm_trails"))
    {
        menu.AddItem("trails", "Trail  !trails");
    }
    AddRenownGroupItem(menu, RenownScreen_Guide, "How it works", "Modes, commands, bars, tokens");
    AddRenownScreenItem(menu, RenownScreen_Site, "Open renown.tf");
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
        ReplySource source = SetCmdReplySource(SM_REPLY_TO_CHAT);
        CommandRenownTimerHud(client, 0);
        SetCmdReplySource(source);
        ShowRenownSettingsMenu(client);
    }
    else if (StrEqual(id, "panel"))
    {
        ReplySource source = SetCmdReplySource(SM_REPLY_TO_CHAT);
        CommandRenownTimerSide(client, 0);
        SetCmdReplySource(source);
        ShowRenownSettingsMenu(client);
    }
    else if (StrEqual(id, "callouts"))
    {
        ToggleRenownLastRobots(client, false);
        ShowRenownSettingsMenu(client);
    }
    else if (StrEqual(id, "arrows"))
    {
        ToggleRenownArrows(client, false);
        ShowRenownSettingsMenu(client);
    }
    else if (StrEqual(id, "trails"))
    {
        FakeClientCommand(client, "sm_trails");
    }
    else
    {
        ShowRenownScreen(client, FindRenownScreen(id));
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
    AssertEq("!records opens This mission", view_as<int>(FindRenownScreen("sm_records")), view_as<int>(RenownScreen_Records));
    AssertEq("!settings opens Settings", view_as<int>(FindRenownScreen("sm_settings")), view_as<int>(RenownScreen_Settings));
    AssertEq("!setting opens Settings", view_as<int>(FindRenownScreen("sm_setting")), view_as<int>(RenownScreen_Settings));
    AssertEq("!match opens Live match", view_as<int>(FindRenownScreen("sm_match")), view_as<int>(RenownScreen_Live));
    AssertEq("!heads opens Live match", view_as<int>(FindRenownScreen("sm_heads")), view_as<int>(RenownScreen_Live));
    AssertEq("!robots opens Live match", view_as<int>(FindRenownScreen("sm_robots")), view_as<int>(RenownScreen_Live));
    AssertEq("!robot opens Live match", view_as<int>(FindRenownScreen("sm_robot")), view_as<int>(RenownScreen_Live));
    AssertEq("!perks opens Live match", view_as<int>(FindRenownScreen("sm_perks")), view_as<int>(RenownScreen_Live));
    AssertEq("!achievements opens renown.tf", view_as<int>(FindRenownScreen("sm_achievements")), view_as<int>(RenownScreen_Site));
    AssertEq("!store opens the Shop", view_as<int>(FindRenownScreen("sm_store")), view_as<int>(RenownScreen_Shop));
    AssertEq("record opens This mission", view_as<int>(FindRenownScreen("record")), view_as<int>(RenownScreen_Records));
    // Every word a chat command is registered for leads to a screen.
    char commands[][] = { "sm_menu", "sm_live", "sm_match", "sm_playlist", "sm_stats", "sm_contracts", "sm_contract", "sm_mastery", "sm_records", "sm_tokens", "sm_spells", "sm_armory", "sm_shop", "sm_store", "sm_settings", "sm_setting", "sm_guide", "sm_site", "sm_heads", "sm_robots", "sm_robot", "sm_perks", "sm_achievements",
        "sm_armoury", "sm_imprints", "sm_ranks", "sm_boards", "sm_lb", "sm_leaderboard", "sm_leaderboards",
        "sm_myrank", "sm_rank", "sm_level", "sm_xp", "sm_place", "sm_seasonboard", "sm_seasontop", "sm_careerboard",
        "sm_careertop", "sm_nations", "sm_countries", "sm_country", "sm_mannco", "sm_catalog", "sm_wallet",
        "sm_pass", "sm_seasonpass", "sm_battlepass", "sm_bp", "sm_merc", "sm_profile", "sm_me" };
    for (int index = 0; index < sizeof(commands); index++)
    {
        AssertTrue(commands[index], FindRenownScreen(commands[index]) != RenownScreen_None);
        AssertTrue(commands[index], CommandExists(commands[index]));
    }
    AssertTrue("!pr is registered", CommandExists("sm_pr"));
    // !bars is the Australium bars guide, not a screen; the old currency
    // has no command any more.
    AssertTrue("!bars is registered", CommandExists("sm_bars"));
    AssertEq("!bars is no screen", view_as<int>(FindRenownScreen("sm_bars")), view_as<int>(RenownScreen_None));
    AssertEq("no command for the old currency", view_as<int>(FindRenownScreen("sm_shards")), view_as<int>(RenownScreen_None));
    char list[64] = "Quick Hands II, Steady Aim I, Phoenix";
    CutRenownMenuList(list, sizeof(list), 37);
    AssertStrEq("a list that fits stays whole", list, "Quick Hands II, Steady Aim I, Phoenix");
    CutRenownMenuList(list, sizeof(list), 36);
    AssertStrEq("a long list ends on a whole item", list, "Quick Hands II and 2 more");
    // The records menu runs a known command for every item.
    AssertEq("records items", sizeof(g_RenownRecordsItemIds), sizeof(g_RenownRecordsItemLabels));
}
#endif
