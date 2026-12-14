#if defined _RENOWN_MENU_HELP_INCLUDED
    #endinput
#endif
#define _RENOWN_MENU_HELP_INCLUDED

// Menu: How it works. A short guide inside the game, so a new merc learns
// the chat commands, Spell Shards, tokens and spells without the website.
// Opened from !renown > How it works, !guide or !help. Each topic is a
// read-only panel whose Back returns to the topic list; the last item opens
// renown.tf, as !site does.
// Included from menu.inc.

#define RENOWN_HELP_TOPIC_COUNT 6

char g_RenownHelpTopicIds[RENOWN_HELP_TOPIC_COUNT][] = { "modes", "commands", "records", "shards", "tokens", "spells" };
char g_RenownHelpTopicLabels[RENOWN_HELP_TOPIC_COUNT][] = { "The modes", "Commands: menus", "Commands: records and more", "Spell Shards and the Free armory", "Class and weapon tokens", "Spells" };

public Action CommandRenownGuide(int client, int args)
{
    if (!IsRenownPlayer(client))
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
    menu.SetTitle("How it works\nPick a topic. renown.tf/docs has the full rules\n ");
    for (int topic = 0; topic < RENOWN_HELP_TOPIC_COUNT; topic++)
    {
        menu.AddItem(g_RenownHelpTopicIds[topic], g_RenownHelpTopicLabels[topic]);
    }
    AddRenownScreenItem(menu, RenownScreen_Site, "Open renown.tf");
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
    int topic = FindRenownHelpTopic(id);
    if (topic == -1)
    {
        ShowRenownScreen(client, FindRenownScreen(id));
        return 0;
    }
    ShowRenownHelpTopic(client, topic);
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
    Panel panel = new Panel();
    SetRenownPanelHead(panel, g_RenownHelpTopicLabels[topic], "How it works");
    switch (topic)
    {
        case 0: DrawRenownHelpModes(panel);
        case 1: DrawRenownHelpCommands(panel);
        case 2: DrawRenownHelpRecordCommands(panel);
        case 3: DrawRenownHelpShards(panel, client);
        case 4: DrawRenownHelpTokens(panel, client);
        case 5: DrawRenownHelpSpells(panel);
    }
    DrawRenownPanelFooter(panel);
    panel.Send(client, RenownHelpPanelHandler, MENU_TIME_FOREVER);
    delete panel;
}

// Every server runs one of these: Missions (Blitz, Elite Ops), Expeditions
// (Raid, Escort), Gauntlet, Invasion, and AOT on normal TF2 maps. TF2 cuts
// a long menu short, so each panel stays within about 450 characters.
void DrawRenownHelpModes(Panel panel)
{
    panel.DrawText("Missions: MvM waves on the clock. Faster");
    panel.DrawText("clears earn more stars, and stars are XP.");
    panel.DrawText("Expeditions: one endless wave. Spells and");
    panel.DrawText("weapon drops work here only. Bank your XP");
    panel.DrawText("at the Extraction Teleporter.");
    panel.DrawText("Gauntlet: a perk after each wave (!perk)");
    panel.DrawText("until the squad's Spare Parts run out.");
    panel.DrawText("Invasion: you play the robots on BLU.");
    panel.DrawText("AOT: robot waves on normal TF2 maps.");
    panel.DrawText("Every credit you pick up is XP. F4: ready.");
}

// Every menu screen has a chat command of its own name, so what a merc
// reads in the menu is what they type. !renown <name> works too. The full
// list is on renown.tf/docs/commands.
void DrawRenownHelpCommands(Panel panel)
{
    panel.DrawText("Type these in chat:");
    panel.DrawText("!renown  the menu");
    panel.DrawText("!live  this match       !playlist  modifiers");
    panel.DrawText("!stats  your career     !contracts  contracts");
    panel.DrawText("!records  times, ranks  !mastery  class ranks");
    panel.DrawText("!tokens  craft tokens   !spells  buy and equip");
    panel.DrawText("!armory  spend shards   !settings  HUD, radar");
    panel.DrawText("!radar  team radar      !trails  your trail");
    panel.DrawText("!guide  this guide      !site  renown.tf");
}

void DrawRenownHelpRecordCommands(Panel panel)
{
    panel.DrawText("Type these in chat:");
    panel.DrawText("!wr  record     !top  top 10     !pb  your best");
    panel.DrawText("!rank  season place     !splits  wave times");
    panel.DrawText("!records opens all of these as a menu.");
    panel.DrawText("!hud  run timer on or off");
    panel.DrawText("!callouts  mark the last robots   !spot  once");
    panel.DrawText("!endscreen  last run    !rate  rate the match");
    panel.DrawText("!g <text>  chat with every Renown server");
    panel.DrawText("!perk  Gauntlet perks   !ready  Invasion");
    panel.DrawText("!aug  robot upgrades    !version  server build");
}

void DrawRenownHelpShards(Panel panel, int client)
{
    DrawRenownPanelLine(panel, "You have %d Spell Shards.", GetRenownSpellShards(client));
    panel.DrawText(" ");
    panel.DrawText("How to get them:");
    panel.DrawText("- 5 for every career level you gain");
    panel.DrawText("- 10 for every season level you gain");
    DrawRenownPanelLine(panel, "- %d from the crystal a Chaos robot drops", RENOWN_CHAOS_KILL_SHARDS);
    panel.DrawText("  (the purple ones in Expeditions; first to grab it)");
    panel.DrawText("- some level rewards on renown.tf");
    panel.DrawText(" ");
    panel.DrawText("Spend them on spells in !spells, or in !armory.");
    panel.DrawText("Each item is bought once and kept for good.");
    panel.DrawText("They are earned only: shards are never sold.");
}

void DrawRenownHelpTokens(Panel panel, int client)
{
    DrawRenownPanelLine(panel, "You hold %d tokens.", CountPlayerTokens(client));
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
    panel.DrawText("Buy a spell once with Spell Shards in !spells,");
    panel.DrawText("then equip one at a time there.");
    panel.DrawText(" ");
    panel.DrawText("Cast it with TF2's spell key (H by default).");
    DrawRenownPanelLine(panel, "One charge, back %d seconds after you cast.", RoundToFloor(RENOWN_SPELL_RECHARGE));
    panel.DrawText("Spells never hurt you or your team.");
    panel.DrawText(" ");
    panel.DrawText("Some Expeditions roll a spell modifier:");
    panel.DrawText("Spell Drops: books on the map, walk over one");
    panel.DrawText("for a random spell, one cast.");
    DrawRenownPanelLine(panel, "Wild Magic: a random spell, a new one %d", RoundToFloor(RENOWN_WILD_MAGIC_REROLL));
    panel.DrawText("seconds after each cast, and it never runs out.");
}

#if defined RENOWN_TESTS
public void RenownTest_HelpAndArmory()
{
    AssertEq("guide topics found", FindRenownHelpTopic("spells"), 5);
    AssertEq("records commands topic", FindRenownHelpTopic("records"), 2);
    AssertEq("first guide topic", FindRenownHelpTopic("modes"), 0);
    AssertEq("unknown guide topic", FindRenownHelpTopic("nope"), -1);
    int golden = FindRenownShopItemByAttribute("turn to gold on kill");
    AssertTrue("Golden finish found by its saved id", golden >= 0);
    AssertTrue("Golden finish sets TF2's turn to gold", golden >= 0 && StrEqual(g_RenownShopTf2Attributes[golden], "turn to gold"));
    int fireball = FindRenownShopItemByAttribute("spell: fireball");
    AssertTrue("spell imprint sets no made-up attribute", fireball >= 0 && g_RenownShopTf2Attributes[fireball][0] == '\0');
}
#endif
