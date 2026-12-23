#if defined _RENOWN_TESTS_TIERS_INCLUDED
    #endinput
#endif
#define _RENOWN_TESTS_TIERS_INCLUDED

// Unit tests: robot tiers and the tier test commands.
// Included from tests.inc.

// ---------------------------------------------------------------- robot tiers

// The team whose player list TF2 keeps a stand-in on, plus 1. 0: its own team's.
int g_RenownTestListTeam[MAXPLAYERS + 1];

// Mann vs. Machine keeps everyone but its own robots off BLU, so a stand-in is
// put there directly. TF2 still has it on its old team's list.
void PutRenownTestClientOnTeam(int client, int team)
{
    int list = GetClientTeam(client);
    if (list == team)
    {
        return;
    }
    if (g_RenownTestListTeam[client] == 0)
    {
        g_RenownTestListTeam[client] = list + 1;
    }
    SetEntProp(client, Prop_Send, "m_iTeamNum", team);
}

// A leaving stand-in goes back to the team TF2 lists it on: TF2 takes it off
// its team's list only, and a list that kept it crashed the server once a
// later stand-in left that team (#268). Called from OnClientDisconnect.
void ReturnRenownTestClientToListTeam(int client)
{
    int list = g_RenownTestListTeam[client] - 1;
    g_RenownTestListTeam[client] = 0;
    if (list >= 0 && IsClientInGame(client))
    {
        SetEntProp(client, Prop_Send, "m_iTeamNum", list);
    }
}

// A robot stand-in: a fake client on the robots' team, as a Heavy.
int CreateRenownTestRobot(const char[] name, bool giant, float scale)
{
    int bot = CreateFakeClient(name);
    if (bot <= 0)
    {
        return 0;
    }
    ChangeClientTeam(bot, view_as<int>(TFTeam_Blue));
    PutRenownTestClientOnTeam(bot, view_as<int>(TFTeam_Blue));
    TF2_SetPlayerClass(bot, TFClass_Heavy);
    TF2_RespawnPlayer(bot);
    if (HasEntProp(bot, Prop_Send, "m_bIsMiniBoss"))
    {
        SetEntProp(bot, Prop_Send, "m_bIsMiniBoss", giant ? 1 : 0);
    }
    SetRenownTestScale(bot, scale);
    return bot;
}

void SetRenownTestScale(int bot, float scale)
{
    char text[32];
    FormatEx(text, sizeof(text), "%.3f 0", scale);
    SetVariantString(text);
    AcceptEntityInput(bot, "SetModelScale");
}

float GetRenownTestScale(int bot)
{
    return GetEntPropFloat(bot, Prop_Send, "m_flModelScale");
}

// The "max health additive bonus" on a robot, or -1 without tf2attributes.
float GetRenownTestHealthBonus(int bot)
{
#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        Address attribute = TF2Attrib_GetByName(bot, "max health additive bonus");
        return attribute == Address_Null ? 0.0 : TF2Attrib_GetValue(attribute);
    }
#endif
    return -1.0;
}

// Size and health of a tier (tiers.inc), on stand-ins: a giant keeps its
// size or more, the extra health is an attribute that the next robot does
// not keep, and a Sentry Buster or a boss is never tiered.
public void RenownTest_RobotTiers()
{
    int giant = CreateRenownTestRobot("Renown Test Tier Giant", true, 1.75);
    int small = CreateRenownTestRobot("Renown Test Tier Robot", false, 1.0);
    int big = CreateRenownTestRobot("Renown Test Tier Big Giant", true, 2.5);
    int buster = CreateRenownTestRobot("Renown Test Tier Buster", true, 1.75);
    bool made = giant > 0 && small > 0 && big > 0 && buster > 0;

    float giantOver, giantMega, smallMega, bigOver, busterScale;
    bool giantStock, busterExempt, bossExempt;
    int busterTier = -1;
    int extra = -1;
    int added = -1;
    int addedAfter = -1;
    int healthSet = -2;
    float bonus = -1.0;
    float bonusAfter = -1.0;
    if (made)
    {
        giantStock = IsRenownTierExempt(giant);
        ApplyThreatVariant(giant, Tier_Overcharged);
        giantOver = GetRenownTestScale(giant);
        ClearRenownTierBonus(giant);
        SetRenownTestScale(giant, 1.75);
        ApplyThreatVariant(giant, Tier_Megacharged);
        giantMega = GetRenownTestScale(giant);
        ClearRenownTierBonus(giant);
        // A robot the mission made 1.25x: 1.65x on top is past the 1.9 cap.
        SetRenownTestScale(small, 1.25);
        ApplyThreatVariant(small, Tier_Megacharged);
        smallMega = GetRenownTestScale(small);
        SetRenownTestScale(small, 1.0);
        ApplyThreatVariant(big, Tier_Overcharged);
        bigOver = GetRenownTestScale(big);
        ClearRenownTierBonus(big);

        // Health: an Overcharged robot has 2x this life's maximum.
        ClearRenownTierBonus(small);
        ApplyThreatVariant(small, Tier_Overcharged);
        extra = RoundToFloor(float(g_BotBaseHealth[small]) * g_TierHealth[Tier_Overcharged]) - g_BotBaseHealth[small];
        healthSet = GetClientHealth(small) - g_BotBaseHealth[small];
        added = g_RenownTierHealthAdded[small];
        bonus = GetRenownTestHealthBonus(small);
        // The bot's next robot starts with what it had before.
        ClearRenownTierBonus(small);
        addedAfter = g_RenownTierHealthAdded[small];
        bonusAfter = GetRenownTestHealthBonus(small);

        // A Sentry Buster is known by its icon, which TF2 sets from the
        // popfile. Writing m_iszClassIcon from a plugin stops this server
        // (SourceMod 1.13, 64-bit: "Invalid plugin address"), so the icon
        // rule is checked on its own, and the stand-in for the spawn timer is
        // exempt the other way, by a boss bar.
        busterExempt = IsRenownTierExemptRobot("sentry_buster", false) && IsRenownTierExemptRobot("demo_sentry_buster_giant", false) && !IsRenownTierExemptRobot("demoman", false) && !IsRenownTierExemptRobot("", false);
        bool bossBar = HasEntProp(buster, Prop_Send, "m_bUseBossHealthBar");
        if (bossBar)
        {
            SetEntProp(buster, Prop_Send, "m_bUseBossHealthBar", 1);
        }
        // The spawn timer, many times, in an Expedition (the one mode that
        // charges robots): it never charges an exempt robot.
        bool savedRun = g_RunActive;
        RenownMode savedMode = g_Mode;
        g_RunActive = true;
        g_Mode = Mode_Expedition;
        g_BotTier[buster] = view_as<int>(Tier_Civilian);
        for (int roll = 0; roll < 300; roll++)
        {
            Timer_ApplyThreatTier(null, GetClientUserId(buster));
        }
        g_RunActive = savedRun;
        g_Mode = savedMode;
        busterTier = g_BotTier[buster];
        busterScale = GetRenownTestScale(buster);
        if (bossBar)
        {
            SetEntProp(buster, Prop_Send, "m_bUseBossHealthBar", 0);
        }
        if (HasEntProp(small, Prop_Send, "m_bUseBossHealthBar"))
        {
            SetEntProp(small, Prop_Send, "m_bUseBossHealthBar", 1);
            bossExempt = IsRenownTierExempt(small);
            SetEntProp(small, Prop_Send, "m_bUseBossHealthBar", 0);
        }
    }
    int bots[4];
    bots[0] = giant;
    bots[1] = small;
    bots[2] = big;
    bots[3] = buster;
    for (int index = 0; index < sizeof(bots); index++)
    {
        if (bots[index] > 0 && IsClientInGame(bots[index]))
        {
            ClearRenownTierBonus(bots[index]);
            g_BotTier[bots[index]] = -1;
            KickClient(bots[index], "Renown test");
        }
    }

    AssertTrue("four robot stand-ins joined", made);
    AssertFalse("a plain giant is not exempt", giantStock);
    AssertTrue("Overcharged giant: 1.75 times 1.3, capped at 2.2", giantOver > 2.19 && giantOver < 2.21);
    AssertTrue("Australium giant: capped at 2.2", giantMega > 2.19 && giantMega < 2.21);
    AssertTrue("Australium giant: never below 1.75", giantMega >= 1.75);
    AssertTrue("Australium robot: capped at 1.9", smallMega > 1.89 && smallMega < 1.91);
    AssertTrue("a giant the mission made 2.5 is not shrunk by a charge", bigOver > 2.49 && bigOver < 2.51);
    AssertEq("Overcharged: health is set to 2x", healthSet, extra);
    if (bonus < 0.0)
    {
        PrintToServer("%s robot tiers: no tf2attributes on this server; the extra health is overheal here", RENOWN_TEST_TAG);
        AssertEq("without tf2attributes nothing is remembered", added, 0);
    }
    else
    {
        AssertEq("Overcharged: the extra health is remembered", added, extra);
        AssertTrue("Overcharged: max health additive bonus holds the extra", bonus > float(extra) - 0.5 && bonus < float(extra) + 0.5);
        AssertEq("next robot: nothing remembered", addedAfter, 0);
        AssertTrue("next robot: the bonus is gone", bonusAfter < 0.5);
    }
    AssertTrue("a Sentry Buster is exempt, by its icon", busterExempt);
    AssertEq("an exempt robot is never charged by the spawn timer", busterTier, view_as<int>(Tier_Civilian));
    AssertTrue("and keeps its size", busterScale > 1.74 && busterScale < 1.76);
    AssertTrue("a boss is exempt", bossExempt);
}

// sm_renown_test_tier <1-3>: the charge class on every live robot without one
// (1 Overcharged, 2 Megacharged, 3 Chaos), as
// the spawn timer would, for a live check with sm_renown_test_tierlist.
public Action Command_RenownTestTier(int args)
{
    int tier = args >= 1 ? GetCmdArgInt(1) : 2;
    if (tier < 1 || tier >= view_as<int>(Tier_Count))
    {
        PrintToServer("%s tier must be 1 to %d", RENOWN_TEST_TAG, view_as<int>(Tier_Count) - 1);
        return Plugin_Handled;
    }
    for (int bot = 1; bot <= MaxClients; bot++)
    {
        if (!IsRenownRobotClient(bot) || !IsPlayerAlive(bot) || g_BotTier[bot] > view_as<int>(Tier_Civilian))
        {
            continue;
        }
        if (IsRenownTierExempt(bot))
        {
            PrintToServer("%s tier: %N is exempt, left alone", RENOWN_TEST_TAG, bot);
            continue;
        }
        float scale = GetRenownTestScale(bot);
        int health = GetClientHealth(bot);
        ApplyThreatVariant(bot, view_as<RenownTier>(tier));
        PrintToServer("%s tier: %N tier %d scale %.2f -> %.2f health %d -> %d", RENOWN_TEST_TAG, bot, tier, scale, GetRenownTestScale(bot), health, GetClientHealth(bot));
    }
    return Plugin_Handled;
}

public Action Command_RenownTestTierList(int args)
{
    int resource = GetPlayerResourceEntity();
    for (int bot = 1; bot <= MaxClients; bot++)
    {
        if (!IsRenownRobotClient(bot) || !IsPlayerAlive(bot))
        {
            continue;
        }
        int maxHealth = resource > 0 && HasEntProp(resource, Prop_Send, "m_iMaxHealth") ? GetEntProp(resource, Prop_Send, "m_iMaxHealth", _, bot) : -1;
        PrintToServer("%s tierlist: %d userid %d [%N] tier %d giant %d exempt %d scale %.2f health %d max %d bonus %.0f added %d", RENOWN_TEST_TAG, bot, GetClientUserId(bot), bot, g_BotTier[bot], IsRenownGiantRobot(bot), IsRenownTierExempt(bot), GetRenownTestScale(bot), GetClientHealth(bot), maxHealth, GetRenownTestHealthBonus(bot), g_RenownTierHealthAdded[bot]);
    }
    return Plugin_Handled;
}
