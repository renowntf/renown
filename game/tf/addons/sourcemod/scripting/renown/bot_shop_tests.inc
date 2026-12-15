#if defined _RENOWN_BOT_SHOP_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_BOT_SHOP_TESTS_INCLUDED

// Bot shopping (bot_shop.inc): unit tests, and sm_renown_test_botshop, the
// check on a real MvM map (RENOWN_TESTS builds only). Included from
// tests.inc.
//
// sm_renown_test_botshop adds a TFBot Soldier to the mercs' side the way
// Defender Bots does (tf_bot_add), the one stand-in merc that shops as one, gives it 2000 credits and walks it through a
// visit to the station with the commands Defender Bots sends: the canteen's
// price held back, two upgrades from its list in place of the bot's own pick,
// two crit charges bought with it when it readies (not Recall), and the
// canteen used and kept across a respawn (without TF2Attributes: that no
// cash is held back instead). Then a credit pack 120 units away is moved
// onto it. It prints "botshop live: PASS|FAIL <check>" lines and
// "botshop live: DONE failed=<n>"
// (tools/plugin-test.ts --live botshop).

#if defined RENOWN_TESTS

#define RENOWN_BOT_SHOP_TEST_SHOPPER "Renown Test Merc Shopper"
#define RENOWN_BOT_SHOP_TEST_CASH 2000
#define RENOWN_BOT_SHOP_TEST_AWAY 120.0

int g_RenownBotShopLiveFailed;
int g_RenownBotShopLiveShopper;
int g_RenownBotShopLivePack = INVALID_ENT_REFERENCE;
int g_RenownBotShopLiveCash;
int g_RenownBotShopLiveCharges;

bool IsRenownBotShopTestShopper(int client)
{
    char name[MAX_NAME_LENGTH];
    GetClientName(client, name, sizeof(name));
    return StrEqual(name, RENOWN_BOT_SHOP_TEST_SHOPPER);
}

public void RenownTest_BotShopRules()
{
    int costs[BotCanteen_Count], held[BotCanteen_Count];
    costs[BotCanteen_Crit] = 100;
    costs[BotCanteen_Uber] = 75;
    costs[BotCanteen_Ammo] = 25;
    costs[BotCanteen_Build] = 50;
    costs[BotCanteen_Recall] = 10;
    AssertEq("a Soldier carries crits", ChooseRenownBotCanteen(TFClass_Soldier, held, costs, 1000), BotCanteen_Crit);
    AssertEq("a Medic carries uber", ChooseRenownBotCanteen(TFClass_Medic, held, costs, 1000), BotCanteen_Uber);
    AssertEq("an Engineer carries building upgrades", ChooseRenownBotCanteen(TFClass_Engineer, held, costs, 1000), BotCanteen_Build);
    AssertEq("80 credits buy uber, not crits", ChooseRenownBotCanteen(TFClass_Soldier, held, costs, 80), BotCanteen_Uber);
    AssertEq("5 credits buy no canteen", ChooseRenownBotCanteen(TFClass_Soldier, held, costs, 5), BotCanteen_None);
    AssertEq("no class, no canteen", ChooseRenownBotCanteen(TFClass_Unknown, held, costs, 1000), BotCanteen_None);
    held[BotCanteen_Crit] = 1;
    AssertEq("a teammate on crits: uber, for a mix", ChooseRenownBotCanteen(TFClass_Soldier, held, costs, 1000), BotCanteen_Uber);
    held[BotCanteen_Uber] = 2;
    AssertEq("fewer on crits than uber: crits", ChooseRenownBotCanteen(TFClass_Soldier, held, costs, 1000), BotCanteen_Crit);
    held[BotCanteen_Crit] = 0;
    held[BotCanteen_Uber] = 0;
    bool recall;
    for (int class = 1; class <= 9; class++)
    {
        recall = recall || ChooseRenownBotCanteen(view_as<TFClassType>(class), held, costs, 1000) == BotCanteen_Recall;
    }
    AssertFalse("no class picks Recall", recall);

    AssertEq("one charge for a canteen's worth", RenownBotCanteenCharges(100, 100), 1);
    AssertEq("two charges for sixteen canteens' worth", RenownBotCanteenCharges(1600, 100), 2);
    AssertEq("never more than three", RenownBotCanteenCharges(9000, 100), 3);
    AssertEq("none short of one", RenownBotCanteenCharges(99, 100), 0);
    AssertEq("none without a price", RenownBotCanteenCharges(1000, 0), 0);

    float bot[3] = { 0.0, 0.0, 0.0 };
    float near[3] = { 150.0, 0.0, 0.0 };
    float far[3] = { 250.0, 0.0, 0.0 };
    float above[3] = { 0.0, 0.0, 120.0 };
    float step[3] = { 100.0, 100.0, 50.0 };
    AssertTrue("credits 150 units away are in reach", RenownBotCashInReach(bot, near, 200.0));
    AssertFalse("credits 250 units away are not", RenownBotCashInReach(bot, far, 200.0));
    AssertFalse("credits a floor up are not", RenownBotCashInReach(bot, above, 200.0));
    AssertTrue("credits up a step are", RenownBotCashInReach(bot, step, 200.0));
    AssertFalse("reach 0 is off", RenownBotCashInReach(bot, near, 0.0));

    int slot;
    char attribute[RENOWN_BOT_SHOP_ATTRIBUTE];
    AssertTrue("a player upgrade reads", ReadRenownBotShopPlanEntry("-1 health regen", slot, attribute, sizeof(attribute)));
    AssertEq("its slot is -1", slot, -1);
    AssertTrue("its attribute has spaces", StrEqual(attribute, "health regen"));
    AssertFalse("an entry without a slot does not", ReadRenownBotShopPlanEntry("damage", slot, attribute, sizeof(attribute)));
}

// The real upgrades file of the test server.
public void RenownTest_BotShopUpgrades()
{
    AssertTrue("TF2's upgrades file reads, from its VPK", LoadRenownBotShopUpgrades("scripts/items/mvm_upgrades.txt") >= 60);
    int crit = FindRenownBotCanteenUpgrade(BotCanteen_Crit);
    AssertEq("crits are the 15th upgrade, as TF2 numbers them", crit, 14);
    int recall = FindRenownBotCanteenUpgrade(BotCanteen_Recall);
    AssertTrue("Recall costs 10", recall != -1 && g_BotShopCost[recall] == 10);
    AssertEq("Recall reads as Recall", RenownBotCanteenOfUpgrade(recall), BotCanteen_Recall);
    AssertEq("damage bonus is no canteen", RenownBotCanteenOfUpgrade(FindRenownBotShopUpgrade("damage bonus", false, 0)), BotCanteen_None);
    AssertTrue("health regen is a player upgrade", FindRenownBotShopUpgrade("health regen", true, 0) != -1);
    AssertEq("damage bonus is not", FindRenownBotShopUpgrade("damage bonus", true, 0), -1);
    AssertTrue("damage bonus comes twice", FindRenownBotShopUpgrade("damage bonus", false, 1) != -1);
    for (int kind = BotCanteen_Crit; kind < BotCanteen_Count; kind++)
    {
        AssertTrue(g_RenownBotCanteenAttributes[kind], FindRenownBotCanteenUpgrade(kind) != -1);
    }
    for (int class = 1; class <= 9; class++)
    {
        char entries[RENOWN_BOT_SHOP_PLAN_SIZE][RENOWN_BOT_SHOP_ATTRIBUTE + 8];
        int count = SplitRenownBotShopPlan(view_as<TFClassType>(class), entries);
        AssertTrue("every class has a plan", count >= 5);
        for (int entry = 0; entry < count; entry++)
        {
            int slot;
            char attribute[RENOWN_BOT_SHOP_ATTRIBUTE], text[128];
            bool read = ReadRenownBotShopPlanEntry(entries[entry], slot, attribute, sizeof(attribute));
            Format(text, sizeof(text), "class %d plan: %s is a station upgrade", class, entries[entry]);
            AssertTrue(text, read && FindRenownBotShopUpgrade(attribute, slot == -1, 0) != -1);
        }
    }
    // Read again as the server needs it.
    g_BotShopUpgradeCount = 0;
}

// ------------------------------------------------------------ live check

void InitRenownBotShopLiveTests()
{
    RegServerCmd("sm_renown_test_botshop", Command_RenownTestBotShop, "Test build: walk a stand-in Defender Bot through the upgrade station and a credit pickup");
}

void NoteRenownBotShopLive(const char[] check, bool passed)
{
    PrintToServer("%s botshop live: %s %s", RENOWN_TEST_TAG, passed ? "PASS" : "FAIL", check);
    if (!passed)
    {
        g_RenownBotShopLiveFailed++;
    }
}

void SendRenownBotShopLive(int client, const char[] command)
{
    KeyValues kv = new KeyValues(command);
    FakeClientCommandKeyValues(client, kv);
    delete kv;
}

void SendRenownBotShopLiveUpgrade(int client, int slot, int upgrade, int count)
{
    KeyValues kv = new KeyValues("MVM_Upgrade");
    kv.JumpToKey("upgrade", true);
    kv.SetNum("itemslot", slot);
    kv.SetNum("upgrade", upgrade);
    kv.SetNum("count", count);
    kv.Rewind();
    FakeClientCommandKeyValues(client, kv);
    delete kv;
}

int RenownBotShopLiveCash(int client)
{
    return GetEntProp(client, Prop_Send, "m_nCurrency");
}

public Action Command_RenownTestBotShop(int args)
{
    g_RenownBotShopLiveFailed = 0;
    g_RenownBotShopLiveShopper = 0;
    // A TFBot, as Defender Bots adds them: TF2 gives it its canteen.
    ServerCommand("tf_bot_add 1 soldier %s easy noquota \"%s\"", RenownMercTeam() == view_as<int>(TFTeam_Blue) ? "blue" : "red", RENOWN_BOT_SHOP_TEST_SHOPPER);
    CreateTimer(1.5, Timer_RenownBotShopLiveStation, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Handled;
}

public Action Timer_RenownBotShopLiveStation(Handle timer)
{
    int client;
    for (int other = 1; other <= MaxClients && client == 0; other++)
    {
        if (IsClientInGame(other) && IsFakeClient(other) && IsRenownBotShopTestShopper(other))
        {
            client = other;
        }
    }
    g_RenownBotShopLiveShopper = client > 0 ? GetClientUserId(client) : 0;
    bool ready = client > 0 && IsPlayerAlive(client) && TF2_GetPlayerClass(client) == TFClass_Soldier;
    NoteRenownBotShopLive("a TFBot Soldier joined the mercs", ready);
    if (!ready)
    {
        FinishRenownBotShopLive();
        return Plugin_Stop;
    }
    NoteRenownBotShopLive("it shops as a Defender Bot", IsRenownShopBot(client));
    int bottles, owned;
    for (int entity = FindEntityByClassname(-1, "tf_powerup_bottle"); entity != -1; entity = FindEntityByClassname(entity, "tf_powerup_bottle"))
    {
        bottles++;
        owned += GetEntPropEnt(entity, Prop_Send, "m_hOwnerEntity") == client ? 1 : 0;
    }
    PrintToServer("%s botshop live: canteens in the world %d, its own from TF2 %d", RENOWN_TEST_TAG, bottles, owned);
    NoteRenownBotShopLive("the station's upgrades are read", EnsureRenownBotShopUpgrades());
    PrintToServer("%s botshop live: %d upgrades from %s", RENOWN_TEST_TAG, g_BotShopUpgradeCount, g_BotShopUpgradesFile);

    SetEntProp(client, Prop_Send, "m_bInUpgradeZone", 1);
    SetEntProp(client, Prop_Send, "m_nCurrency", RENOWN_BOT_SHOP_TEST_CASH);
    SendRenownBotShopLive(client, "MvM_UpgradesBegin");
    bool canteens = CanRenownSellBotCanteens();
    int cash = RenownBotShopLiveCash(client);
    PrintToServer("%s botshop live: at the station: cash %d, held %d, canteen %d x%d, TF2Attributes %d", RENOWN_TEST_TAG, cash, g_BotShopHeld[client], g_BotShopWant[client], g_BotShopWantCharges[client], canteens);
    if (canteens)
    {
        NoteRenownBotShopLive("it carries a canteen at the station", FindRenownBotBottle(client) != -1);
        NoteRenownBotShopLive("two crit charges' price is held back", g_BotShopWant[client] == BotCanteen_Crit && g_BotShopHeld[client] == 200 && cash == RENOWN_BOT_SHOP_TEST_CASH - 200);
    }
    else
    {
        PrintToServer("%s botshop live: TF2Attributes is not loaded: the canteen checks are left out", RENOWN_TEST_TAG);
        NoteRenownBotShopLive("without TF2Attributes no cash is held back", g_BotShopHeld[client] == 0 && cash == RENOWN_BOT_SHOP_TEST_CASH);
    }

    // Defender Bots' own pick, which the steering replaces.
    int own = FindRenownBotShopUpgrade("maxammo primary increased", false, 0);
    int first = BuyRenownBotShopLive(client, own);
    NoteRenownBotShopLive("its first upgrade is the first on its list (damage bonus)", first != -1 && first == FindRenownBotShopUpgrade("damage bonus", false, 0));
    int second = BuyRenownBotShopLive(client, own);
    NoteRenownBotShopLive("its second is another from its list", second != -1 && second != first && second != own);

    if (!canteens)
    {
        SendRenownBotShopLive(client, "MvM_UpgradesDone");
        SetEntProp(client, Prop_Send, "m_bInUpgradeZone", 0);
        g_RenownBotShopLiveCharges = -1;
        TF2_RespawnPlayer(client);
        CreateTimer(0.5, Timer_RenownBotShopLiveRespawned, 0, TIMER_FLAG_NO_MAPCHANGE);
        return Plugin_Stop;
    }
    // Readying: the held 200 buys two crit charges.
    cash = RenownBotShopLiveCash(client);
    FakeClientCommand(client, "tournament_player_readystate 1");
    FakeClientCommand(client, "tournament_player_readystate 0");
    int bottle = FindRenownBotBottle(client);
    int charges = RenownBotBottleCharges(bottle);
    PrintToServer("%s botshop live: canteen bought: %d charges, kind %d, cash %d (was %d)", RENOWN_TEST_TAG, charges, ReadRenownBotBottle(client, bottle), RenownBotShopLiveCash(client), cash);
    NoteRenownBotShopLive("readying buys two crit charges with the held cash", g_BotShopHeld[client] == 0 && RenownBotShopLiveCash(client) == cash && charges == 2 && ReadRenownBotBottle(client, bottle) == BotCanteen_Crit);

    // Defender Bots' own top-up, at random: Recall does not replace crits.
    cash = RenownBotShopLiveCash(client);
    SendRenownBotShopLiveUpgrade(client, RENOWN_BOT_SHOP_ACTION_SLOT, FindRenownBotCanteenUpgrade(BotCanteen_Recall), 1);
    bottle = FindRenownBotBottle(client);
    NoteRenownBotShopLive("a Recall top-up does not replace them", RenownBotBottleCharges(bottle) == 2 && ReadRenownBotBottle(client, bottle) == BotCanteen_Crit && RenownBotShopLiveCash(client) == cash);
    // A crit top-up is sold: one more charge.
    SendRenownBotShopLiveUpgrade(client, RENOWN_BOT_SHOP_ACTION_SLOT, FindRenownBotCanteenUpgrade(BotCanteen_Crit), 1);
    NoteRenownBotShopLive("a crit top-up is sold", RenownBotBottleCharges(bottle) == 3 && RenownBotShopLiveCash(client) == cash - 100);
    SendRenownBotShopLive(client, "MvM_UpgradesDone");
    SetEntProp(client, Prop_Send, "m_bInUpgradeZone", 0);
    NoteRenownBotShopLive("nothing is left held", g_BotShopHeld[client] == 0);

    // Defender Bots uses it with this command.
    SendRenownBotShopLive(client, "use_action_slot_item_server");
    PrintToServer("%s botshop live: used: %d charges, crit boosted %d", RENOWN_TEST_TAG, RenownBotBottleCharges(bottle), TF2_IsPlayerInCondition(client, TFCond_CritCanteen));
    g_RenownBotShopLiveCharges = RenownBotBottleCharges(bottle);
    TF2_RespawnPlayer(client);
    CreateTimer(0.5, Timer_RenownBotShopLiveRespawned, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownBotShopLiveRespawned(Handle timer)
{
    int client = GetClientOfUserId(g_RenownBotShopLiveShopper);
    if (client == 0 || !IsPlayerAlive(client))
    {
        NoteRenownBotShopLive("it is back after a respawn", false);
        FinishRenownBotShopLive();
        return Plugin_Stop;
    }
    int charges = RenownBotBottleCharges(FindRenownBotBottle(client));
    PrintToServer("%s botshop live: after a respawn: canteen %d, %d charges", RENOWN_TEST_TAG, FindRenownBotBottle(client), charges);
    if (g_RenownBotShopLiveCharges != -1)
    {
        NoteRenownBotShopLive("its canteen charges last a respawn", charges > 0 && charges == g_RenownBotShopLiveCharges && ReadRenownBotBottle(client, FindRenownBotBottle(client)) == BotCanteen_Crit);
    }
    DropRenownBotShopLivePack(client);
    return Plugin_Stop;
}

// One MVM_Upgrade as Defender Bots sends it. The upgrade bought, or -1.
int BuyRenownBotShopLive(int client, int own)
{
    int cash = RenownBotShopLiveCash(client);
    SendRenownBotShopLiveUpgrade(client, 0, own, 1);
    int bought = g_BotShopLastBought[client];
    int spent = cash - RenownBotShopLiveCash(client);
    PrintToServer("%s botshop live: bought upgrade %d (%s) for %d, canteen %d", RENOWN_TEST_TAG, bought, bought != -1 ? g_BotShopAttribute[bought] : "none", spent, FindRenownBotBottle(client));
    return bought != -1 && spent == g_BotShopCost[bought] ? bought : -1;
}

// A credit pack out of its touch, in sight on its floor.
void DropRenownBotShopLivePack(int client)
{
    float origin[3], eye[3], spot[3];
    GetClientAbsOrigin(client, origin);
    GetClientEyePosition(client, eye);
    PrintToServer("%s botshop live: the bot stands at %.0f %.0f %.0f", RENOWN_TEST_TAG, origin[0], origin[1], origin[2]);
    bool found;
    for (int way = 0; way < 16 && !found; way++)
    {
        float angle = way * 22.5 * FLOAT_PI / 180.0;
        float knee[3];
        knee = origin;
        knee[2] += 24.0;
        spot = knee;
        spot[0] += Cosine(angle) * RENOWN_BOT_SHOP_TEST_AWAY;
        spot[1] += Sine(angle) * RENOWN_BOT_SHOP_TEST_AWAY;
        // Clear from its knee and its eye...
        TR_TraceRayFilter(knee, spot, MASK_PLAYERSOLID_BRUSHONLY, RayType_EndPoint, TraceRenownBotShopSight);
        bool clear = !TR_DidHit();
        TR_TraceRayFilter(eye, spot, MASK_SOLID_BRUSHONLY, RayType_EndPoint, TraceRenownBotShopSight);
        clear = clear && !TR_DidHit();
        if (!clear)
        {
            if (way == 0)
            {
                char hit[64];
                int entity = TR_GetEntityIndex();
                if (entity > 0 && IsValidEntity(entity))
                {
                    GetEntityClassname(entity, hit, sizeof(hit));
                }
                PrintToServer("%s botshop live: way 0 blocked at %.2f by %d %s", RENOWN_TEST_TAG, TR_GetFraction(), entity, hit);
            }
            continue;
        }
        // ...with floor under it, at the bot's height.
        float below[3];
        below = spot;
        below[2] -= 48.0;
        TR_TraceRayFilter(spot, below, MASK_PLAYERSOLID_BRUSHONLY, RayType_EndPoint, TraceRenownBotShopSight);
        if (TR_DidHit())
        {
            TR_GetEndPosition(spot);
            spot[2] += 8.0;
            found = FloatAbs(spot[2] - origin[2]) < 24.0;
        }
    }
    NoteRenownBotShopLive("open floor 120 units away", found);
    int pack = found ? CreateEntityByName("item_currencypack_small") : -1;
    if (pack != -1)
    {
        TeleportEntity(pack, spot, NULL_VECTOR, NULL_VECTOR);
        DispatchSpawn(pack);
        g_RenownBotShopLivePack = EntIndexToEntRef(pack);
    }
    NoteRenownBotShopLive("a credit pack dropped", pack != -1);
    g_RenownBotShopLiveCash = RenownBotShopLiveCash(client);
    CreateTimer(1.0, Timer_RenownBotShopLiveCash, 0, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownBotShopLiveCash(Handle timer)
{
    // TF2 does not let a bot take credits; Defender Bots lets its own bots
    // (it is not loaded here), so the check is that the pack came to the bot.
    int client = GetClientOfUserId(g_RenownBotShopLiveShopper);
    int pack = g_RenownBotShopLivePack != INVALID_ENT_REFERENCE ? EntRefToEntIndex(g_RenownBotShopLivePack) : INVALID_ENT_REFERENCE;
    bool came = pack == INVALID_ENT_REFERENCE;
    if (pack != INVALID_ENT_REFERENCE && client > 0)
    {
        float at[3], origin[3];
        GetEntPropVector(pack, Prop_Data, "m_vecAbsOrigin", at);
        GetClientAbsOrigin(client, origin);
        at[2] = origin[2];
        came = GetVectorDistance(at, origin) < 32.0;
    }
    NoteRenownBotShopLive("the credit pack 120 units away came to it", came);
    if (client > 0)
    {
        PrintToServer("%s botshop live: cash %d after the pack (was %d)", RENOWN_TEST_TAG, RenownBotShopLiveCash(client), g_RenownBotShopLiveCash);
    }
    FinishRenownBotShopLive();
    return Plugin_Stop;
}

void FinishRenownBotShopLive()
{
    int pack = g_RenownBotShopLivePack != INVALID_ENT_REFERENCE ? EntRefToEntIndex(g_RenownBotShopLivePack) : INVALID_ENT_REFERENCE;
    if (pack != INVALID_ENT_REFERENCE)
    {
        RemoveEntity(pack);
    }
    g_RenownBotShopLivePack = INVALID_ENT_REFERENCE;
    int client = GetClientOfUserId(g_RenownBotShopLiveShopper);
    if (client > 0)
    {
        KickClient(client, "Renown test done");
    }
    PrintToServer("%s botshop live: DONE failed=%d", RENOWN_TEST_TAG, g_RenownBotShopLiveFailed);
}

#endif
