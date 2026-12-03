#if defined _RENOWN_TF_LOADOUT_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_TF_LOADOUT_LIVE_TESTS_INCLUDED

// The TF2 loadout reports in a running game (RENOWN_TESTS builds only).
// sm_renown_test_tfloadout first runs the loadout unit suite alone
// (tf_loadout_tests.inc), then spawns a stand-in merc (counted as a player,
// see IsRenownTestMerc) and a plain bot as Soldiers. A second later it checks
// that the post_inventory_application read (tf_loadout.inc) took the merc's
// items and skipped the bot. With tf2attributes it then gives the merc's
// weapons a paint, an effect, a killstreak and sheen, an australium flag, a
// style and a custom name, reads again, checks each detail and prints the
// `tfLoadout` part a sync would carry for the merc. Both clients are kicked.

#define RENOWN_TF_LIVE_MERC "Renown Test Merc Loadout"
#define RENOWN_TF_LIVE_BOT "Renown Loadout Bot"
#define RENOWN_TF_LIVE_PAINT 0x2F4F4F
#define RENOWN_TF_LIVE_PAINT_BLU 0x5885A2
#define RENOWN_TF_LIVE_NAME "Loadout Check Shovel"

int g_RenownTfLiveMerc;
int g_RenownTfLiveBot;
int g_RenownTfLiveFailed;

void InitRenownTfLoadoutTests()
{
    RegServerCmd("sm_renown_test_tfloadout", Command_RenownTestTfLoadout, "Test build: check the TF2 loadout read in game with a stand-in merc and a bot");
}

void NoteRenownTfLive(const char[] check, bool passed)
{
    PrintToServer("%s tf loadout live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownTfLiveFailed++;
    }
}

int SpawnRenownTfLiveSoldier(const char[] name)
{
    int client = CreateFakeClient(name);
    if (client <= 0)
    {
        return 0;
    }
    ChangeClientTeam(client, view_as<int>(TFTeam_Red));
    TF2_SetPlayerClass(client, TFClass_Soldier, false, true);
    TF2_RespawnPlayer(client);
    return GetClientUserId(client);
}

public Action Command_RenownTestTfLoadout(int args)
{
    // The unit suite uses client 1's state, so it runs before anyone spawns.
    RunRenownTestSuite("tf loadout reports", RenownTest_TfLoadout);
    g_RenownTfLiveFailed = 0;
    g_RenownTfLiveMerc = SpawnRenownTfLiveSoldier(RENOWN_TF_LIVE_MERC);
    g_RenownTfLiveBot = SpawnRenownTfLiveSoldier(RENOWN_TF_LIVE_BOT);
    CreateTimer(1.0, Timer_RenownTestTfLoadout, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

/** The index of the item read in a weapon slot, or -1. */
int FindRenownTfLiveItem(int client, int slot)
{
    for (int index = 0; index < g_TfLoadoutCount[client]; index++)
    {
        if (g_TfLoadoutSlot[client][index] == slot)
        {
            return index;
        }
    }
    return -1;
}

public Action Timer_RenownTestTfLoadout(Handle timer)
{
    int merc = GetClientOfUserId(g_RenownTfLiveMerc);
    int bot = GetClientOfUserId(g_RenownTfLiveBot);
    bool mercAlive = merc > 0 && IsPlayerAlive(merc);
    bool botAlive = bot > 0 && IsPlayerAlive(bot);
    NoteRenownTfLive("the stand-in merc spawned as a Soldier", mercAlive);
    NoteRenownTfLive("the bot spawned holding a weapon", botAlive && GetPlayerWeaponSlot(bot, 0) > MaxClients);
    if (botAlive)
    {
        NoteRenownTfLive("a bot's items are never read", g_TfLoadoutClass[bot] == 0 && g_TfLoadoutCount[bot] == 0);
    }
    if (mercAlive)
    {
        CheckRenownTfLiveMerc(merc);
    }
    if (merc > 0)
    {
        KickClient(merc, "Renown test");
    }
    if (bot > 0)
    {
        KickClient(bot, "Renown test");
    }
    PrintToServer("%s tf loadout live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownTfLiveFailed);
    return Plugin_Stop;
}

void CheckRenownTfLiveMerc(int merc)
{
    NoteRenownTfLive("the merc's items were read at spawn", g_TfLoadoutClass[merc] == RENOWN_TF_TEST_SOLDIER && g_TfLoadoutCount[merc] >= 3);
    int primary = FindRenownTfLiveItem(merc, 0);
    NoteRenownTfLive("the primary was read", primary >= 0);
    if (primary < 0)
    {
        return;
    }
    bool econ = GetFeatureStatus(FeatureType_Native, "TF2Econ_GetItemLoadoutSlot") == FeatureStatus_Available;
    PrintToServer("%s tf loadout live: tf_econ_data %s, tf2attributes %s", RENOWN_TEST_TAG, econ ? "running" : "absent", LibraryExists("tf2attributes") ? "running" : "absent");
    NoteRenownTfLive(econ ? "tf_econ_data gives the primary position" : "without tf_econ_data the position is left to the API", g_TfLoadoutDetail[merc][primary][RenownTfDetail_Position] == (econ ? 1 : 0));
#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        CheckRenownTfLiveDetails(merc);
    }
#endif
#if defined _ripext_included_
    // What the next sync carries for the merc: the set is new, so it is due.
    JSONObject payload = new JSONObject();
    AddRenownTfLoadout(merc, payload);
    NoteRenownTfLive("a new set goes with the sync", payload.HasKey("tfLoadout"));
    if (payload.HasKey("tfLoadout"))
    {
        char text[2048];
        JSONObject loadout = view_as<JSONObject>(payload.Get("tfLoadout"));
        loadout.ToString(text, sizeof(text));
        delete loadout;
        PrintToServer("%s tf loadout live: tfLoadout %s", RENOWN_TEST_TAG, text);
    }
    delete payload;
    payload = new JSONObject();
    AddRenownTfLoadout(merc, payload);
    NoteRenownTfLive("the same set is not sent again", !payload.HasKey("tfLoadout"));
    delete payload;
#endif
}

#if defined _tf2attributes_included
void CheckRenownTfLiveDetails(int merc)
{
    int primaryWeapon = GetPlayerWeaponSlot(merc, 0);
    int meleeWeapon = GetPlayerWeaponSlot(merc, 2);
    NoteRenownTfLive("the merc holds a primary and a melee", primaryWeapon > MaxClients && meleeWeapon > MaxClients);
    if (primaryWeapon <= MaxClients || meleeWeapon <= MaxClients)
    {
        return;
    }
    TF2Attrib_SetByDefIndex(primaryWeapon, RENOWN_TF_ATTR_PAINT, float(RENOWN_TF_LIVE_PAINT));
    TF2Attrib_SetByDefIndex(primaryWeapon, RENOWN_TF_ATTR_PAINT_BLU, float(RENOWN_TF_LIVE_PAINT_BLU));
    TF2Attrib_SetByDefIndex(primaryWeapon, RENOWN_TF_ATTR_EFFECT, 13.0);
    TF2Attrib_SetByDefIndex(primaryWeapon, RENOWN_TF_ATTR_KILLSTREAK, 3.0);
    TF2Attrib_SetByDefIndex(primaryWeapon, RENOWN_TF_ATTR_SHEEN, 2.0);
    TF2Attrib_SetByDefIndex(primaryWeapon, RENOWN_TF_ATTR_STYLE_OVERRIDE, 1.0);
    TF2Attrib_SetByDefIndex(meleeWeapon, RENOWN_TF_ATTR_AUSTRALIUM, 1.0);
    bool named = GetFeatureStatus(FeatureType_Native, "TF2Attrib_SetFromStringValue") == FeatureStatus_Available
        && TF2Attrib_SetFromStringValue(meleeWeapon, "custom name attr", RENOWN_TF_LIVE_NAME);

    // Read again, as the next resupply would.
    Frame_RenownTfLoadout(GetClientUserId(merc));
    int primary = FindRenownTfLiveItem(merc, 0);
    int melee = FindRenownTfLiveItem(merc, 2);
    NoteRenownTfLive("the primary and melee were read again", primary >= 0 && melee >= 0);
    if (primary < 0 || melee < 0)
    {
        return;
    }
    NoteRenownTfLive("paint (142)", g_TfLoadoutDetail[merc][primary][RenownTfDetail_Paint] == RENOWN_TF_LIVE_PAINT);
    NoteRenownTfLive("BLU paint (261)", g_TfLoadoutDetail[merc][primary][RenownTfDetail_PaintBlu] == RENOWN_TF_LIVE_PAINT_BLU);
    NoteRenownTfLive("unusual effect (134)", g_TfLoadoutDetail[merc][primary][RenownTfDetail_Effect] == 13);
    NoteRenownTfLive("killstreak tier (2025)", g_TfLoadoutDetail[merc][primary][RenownTfDetail_Killstreak] == 3);
    NoteRenownTfLive("sheen (2014)", g_TfLoadoutDetail[merc][primary][RenownTfDetail_Sheen] == 2);
    NoteRenownTfLive("style override (542)", g_TfLoadoutDetail[merc][primary][RenownTfDetail_Style] == 1);
    NoteRenownTfLive("australium (2027)", g_TfLoadoutDetail[merc][melee][RenownTfDetail_Australium] == 1);
    if (named)
    {
        NoteRenownTfLive("custom name", StrEqual(g_TfLoadoutName[merc][melee], RENOWN_TF_LIVE_NAME));
    }
    else
    {
        PrintToServer("%s tf loadout live: custom name not set (TF2Attrib_SetFromStringValue unavailable)", RENOWN_TEST_TAG);
    }
}
#endif
