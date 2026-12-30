#if defined _RENOWN_MENU_HELP_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_HELP_INCLUDED

// Menu: How it works. A short guide inside the game, so a new merc learns
// the chat commands, Australium bars, tokens and spells without the website.
// Opened from !renown > Settings and help > How it works, !guide or !help.
// Each topic is a read-only panel whose Back returns to the topic list.
// Included from menu.inc.

#define RENOWN_HELP_TOPIC_COUNT 6

char g_RenownHelpTopicIds[RENOWN_HELP_TOPIC_COUNT][] = { "modes", "commands", "records", "bars", "tokens", "spells" };
char g_RenownHelpTopicLabels[RENOWN_HELP_TOPIC_COUNT][] = { "The modes", "Commands: menus", "Commands: records and more", "Australium bars", "Class and weapon tokens", "Spells" };

public Action CommandRenownGuide(int client, int args)
{
    if (!IsRenownPlayerOrTold(client, "!guide"))
    {
        return Plugin_Handled;
    }
    ShowRenownHelpMenu(client);
    return Plugin_Handled;
}

int FindRenownHelpTopic(const char[] id)
{
    for (int topic = 0; topic < RENOWN_HELP_TOPIC_COUNT; topic++)
    {
        if (StrEqual(id, g_RenownHelpTopicIds[topic]))
        {
            return topic;
        }
    }
    return -1;
}

void ShowRenownHelpMenu(int client)
{
    if (!IsRenownPlayer(client))
    {
        return;
    }
    Menu menu = new Menu(RenownHelpMenuHandler);
    menu.SetTitle("Settings and help > How it works\nPick a topic. renown.tf/docs has the full rules\n \n");
    for (int topic = 0; topic < RENOWN_HELP_TOPIC_COUNT; topic++)
    {
        menu.AddItem(g_RenownHelpTopicIds[topic], g_RenownHelpTopicLabels[topic]);
    }
    menu.ExitBackButton = true;
    menu.Display(client, MENU_TIME_FOREVER);
}

public int RenownHelpMenuHandler(Menu menu, MenuAction action, int client, int item)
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
            ShowRenownSettingsMenu(client);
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
    ShowRenownHelpTopic(client, FindRenownHelpTopic(id));
    return 0;
}

// Back on a topic panel returns to the topic list.
public int RenownHelpPanelHandler(Menu menu, MenuAction action, int client, int key)
{
    if (action == MenuAction_Select && key == RENOWN_PANEL_KEY_BACK && IsRenownPlayer(client))
    {
        ShowRenownHelpMenu(client);
    }
    return 0;
}

void ShowRenownHelpTopic(int client, int topic)
{
    if (!IsRenownPlayer(client) || topic < 0 || topic >= RENOWN_HELP_TOPIC_COUNT)
    {
        return;
    }
    Panel panel = BuildRenownHelpPanel(client, topic);
    panel.Send(client, RenownHelpPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

// Client 0 is nobody, for the tests: no bars and no tokens.
Panel BuildRenownHelpPanel(int client, int topic)
{
    Panel panel = new Panel();
    SetRenownPanelHead(panel, g_RenownHelpTopicLabels[topic], "How it works");
    switch (topic)
    {
        case 0: DrawRenownHelpModes(panel);
        case 1: DrawRenownHelpCommands(panel);
        case 2: DrawRenownHelpRecordCommands(panel);
        case 3: DrawRenownHelpBars(panel, client);
        case 4: DrawRenownHelpTokens(panel, client > 0 ? CountPlayerTokens(client) : 0);
        case 5: DrawRenownHelpSpells(panel);
    }
    DrawRenownPanelFooter(panel);
    return panel;
}

// Every server runs one of these: Missions (Blitz, Elite Ops), Expeditions
// (Raid, Escort), Gauntlet, Invasion, and AOT on normal TF2 maps. TF2 cuts
// a long menu short, Back and Exit first, so each panel stays within
// RENOWN_MENU_MAX_BYTES. RenownTest_HelpAndArmory measures them.
void DrawRenownHelpModes(Panel panel)
{
    panel.DrawText("Missions: MvM waves on the clock. Faster");
    panel.DrawText("clears earn more stars, and stars are XP.");
    panel.DrawText("Expeditions: one endless wave. Spells");
    panel.DrawText("work here only. Bank your XP at the");
    panel.DrawText("Extraction Teleporter.");
    panel.DrawText("Gauntlet: a perk after each wave (!perk)");
    panel.DrawText("until the squad's Spare Parts run out.");
    panel.DrawText("Invasion: attack on BLU, robots hold RED.");
    panel.DrawText("AOT: robot waves on normal TF2 maps.");
    panel.DrawText("Kills, credits and time are XP. F4: ready.");
}

// Every menu screen has a chat command of its own name, so what a merc
// reads in the menu is what they type. !renown <name> works too. The full
// list is on renown.tf/docs/commands.
void DrawRenownHelpCommands(Panel panel)
{
    panel.DrawText("Type in chat:");
    panel.DrawText("!renown  the menu");
    panel.DrawText("!live  this match   !playlist  modifiers");
    panel.DrawText("!contracts  contracts   !ranks  boards");
    panel.DrawText("!rank  your place   !nations  countries");
    panel.DrawText("!seasonboard   !careerboard");
    panel.DrawText("!shop  spells, store");
    panel.DrawText("!pass  season pass   !merc  your merc");
    panel.DrawText("!stats  career   !mastery  class ranks");
    panel.DrawText("!tokens  craft   !spells  buy, equip");
    panel.DrawText("!armory  imprints   !settings  HUD");
    panel.DrawText("!guide  this guide   !site  renown.tf");
}

char g_RenownHelpRecordLines[][] =
{
    "Type in chat:",
    "!wr  record   !top  top 10   !pb  your best",
    "!splits  wave times   !records  all of these",
    "!hud  timer   !panel  stars   !trails  trail",
    "!callout  mark a place",
    "!markers  the last robots   !spot  once",
    "!arrows  to the objective",
    "!endscreen  last run   !rate  match",
    "!g <text>  chat on all servers",
    "!report <text>  tell staff",
    "!perk  Gauntlet perks   !version  build"
};

void DrawRenownHelpRecordCommands(Panel panel)
{
    for (int line = 0; line < sizeof(g_RenownHelpRecordLines); line++)
    {
        panel.DrawText(g_RenownHelpRecordLines[line]);
    }
}

// Also !bars. The amounts are what the API pays (game-data BAR_EARNINGS).
void DrawRenownHelpBars(Panel panel, int client)
{
    int bars = GetRenownBars(client);
    if (bars >= 0)
    {
        char amount[48];
        FormatRenownBarCount(bars, amount, sizeof(amount));
        DrawRenownPanelLine(panel, "You have %s.", amount);
    }
    else
    {
        panel.DrawText("Your bars are not loaded yet.");
    }
    panel.DrawText(" ");
    panel.DrawText("How to get them:");
    DrawRenownPanelLine(panel, "- %d for every career level you gain", RENOWN_BARS_CAREER_LEVEL);
    DrawRenownPanelLine(panel, "- %d for every season level you gain", RENOWN_BARS_SEASON_LEVEL);
    DrawRenownPanelLine(panel, "- %d from the crystal a Cursed robot drops", RENOWN_CHAOS_KILL_BARS);
    panel.DrawText("  (purple, in Expeditions, first to grab it)");
    panel.DrawText("- some level rewards on renown.tf");
    panel.DrawText(" ");
    panel.DrawText("Spend them in !spells, !armory and the");
    panel.DrawText("Mann Co. Store on renown.tf.");
    panel.DrawText("Each item is yours for good.");
    panel.DrawText("Bars are earned in play only, never sold.");
}

void DrawRenownHelpTokens(Panel panel, int tokens)
{
    DrawRenownPanelLine(panel, "You hold %d tokens.", tokens);
    panel.DrawText(" ");
    panel.DrawText("Robots drop tokens as small gems.");
    panel.DrawText("Walk over one to take it: only you get it.");
    panel.DrawText("Class token: for one class, Scout to Spy.");
    panel.DrawText("Weapon token: primary, secondary or melee.");
    panel.DrawText(" ");
    panel.DrawText("Qualities: Freelance, Mercenary, Commando, Elite.");
    DrawRenownPanelLine(panel, "Craft up in !tokens: %d Freelance make", g_CommandCraftCounts[1]);
    DrawRenownPanelLine(panel, "1 Mercenary, %d Mercenary 1 Commando, %d Commando 1 Elite.", g_CommandCraftCounts[2], g_CommandCraftCounts[3]);
    panel.DrawText("Charged robots in Expeditions drop better ones.");
}

void DrawRenownHelpSpells(Panel panel)
{
    panel.DrawText("Spells work in Expeditions only.");
    panel.DrawText("Buy them with bars in !spells,");
    panel.DrawText("and equip one at a time.");
    panel.DrawText(" ");
    panel.DrawText("Cast it with TF2's spell key (H by default).");
    DrawRenownPanelLine(panel, "One charge, back %d seconds after you cast.", RoundToFloor(RENOWN_SPELL_RECHARGE));
    panel.DrawText("Spells never hurt you or your team.");
    panel.DrawText(" ");
    panel.DrawText("Some Expeditions roll a spell modifier:");
    panel.DrawText("Spell Drops: books on the map, each a random");
    panel.DrawText("spell, one cast.");
    DrawRenownPanelLine(panel, "Wild Magic: a new random spell %d seconds", RoundToFloor(RENOWN_WILD_MAGIC_REROLL));
    panel.DrawText("after each cast, without end.");
}

#if defined RENOWN_TESTS
// A command from a merc with no team yet, one with a team and the console
// (IsRenownPlayerOrTold in ui.inc).
void CheckRenownTeamFirst()
{
    int merc = CreateRenownExpTestMerc("Team First");
    AssertTrue("a stand-in merc joined", merc > 0);
    g_RenownTestNoTeamMerc = merc;
    bool noTeam = IsRenownPlayerOrTold(merc, "!rate");
    g_RenownTestNoTeamMerc = 0;
    bool team = IsRenownPlayerOrTold(merc, "!rate");
    bool console = IsRenownPlayerOrTold(0, "!rate");
    DropRenownExpTestMerc(merc);
    AssertFalse("no team yet: told to pick one", noTeam);
    AssertTrue("on a team the command goes on", team);
    AssertFalse("the server console is told too", console);
}

public void RenownTest_HelpAndArmory()
{
    AssertEq("guide topics found", FindRenownHelpTopic("spells"), 5);
    AssertEq("records commands topic", FindRenownHelpTopic("records"), 2);
    AssertEq("Australium bars topic", FindRenownHelpTopic("bars"), 3);
    AssertEq("no topic for the old currency", FindRenownHelpTopic("shards"), -1);
    AssertEq("first guide topic", FindRenownHelpTopic("modes"), 0);
    AssertEq("unknown guide topic", FindRenownHelpTopic("nope"), -1);
    for (int topic = 0; topic < RENOWN_HELP_TOPIC_COUNT; topic++)
    {
        // A radio panel holds 512 bytes.
        Panel panel = BuildRenownHelpPanel(0, topic);
        int bytes = 512 - panel.TextRemaining;
        delete panel;
        AssertTrue(g_RenownHelpTopicLabels[topic], bytes > 0 && bytes <= RENOWN_MENU_MAX_BYTES);
    }
    bool report = false;
    for (int line = 0; line < sizeof(g_RenownHelpRecordLines); line++)
    {
        report = report || StrContains(g_RenownHelpRecordLines[line], "!report") != -1;
    }
    AssertTrue("the guide names !report", report);
    CheckRenownTeamFirst();
    int golden = FindRenownShopItemByAttribute("turn to gold on kill");
    AssertTrue("Golden finish found by its saved id", golden >= 0);
    AssertTrue("Golden finish sets TF2's turn to gold", golden >= 0 && StrEqual(g_RenownShopTf2Attributes[golden], "turn to gold"));
    int fireball = FindRenownShopItemByAttribute("spell: fireball");
    AssertTrue("spell imprint sets no made-up attribute", fireball >= 0 && g_RenownShopTf2Attributes[fireball][0] == '\0');
}
#endif
