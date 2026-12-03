#if defined _RENOWN_SMISSMAS_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SMISSMAS_TESTS_INCLUDED

// Checks of smissmas.inc, run by tests.inc in a test build only.


public void RenownTest_SmissmasTheme()
{
    AssertTrue("auto, API winter", RenownSmissmasDecision("auto", "winter", 6, 1));
    AssertFalse("auto, API foundry, even in December", RenownSmissmasDecision("auto", "foundry", 12, 25));
    AssertFalse("auto, API halloween", RenownSmissmasDecision("auto", "halloween", 10, 31));
    AssertTrue("auto, no API, 1 December", RenownSmissmasDecision("auto", "", 12, 1));
    AssertTrue("auto, no API, 7 January", RenownSmissmasDecision("auto", "", 1, 7));
    AssertFalse("auto, no API, 8 January", RenownSmissmasDecision("auto", "", 1, 8));
    AssertFalse("auto, no API, 30 November", RenownSmissmasDecision("auto", "", 11, 30));
    AssertTrue("on beats the API", RenownSmissmasDecision("on", "foundry", 6, 1));
    AssertFalse("off beats the API", RenownSmissmasDecision("off", "winter", 12, 25));
    AssertTrue("an unknown mode is auto", RenownSmissmasDecision("maybe", "winter", 6, 1));
    AssertTrue("renown_smissmas exists", g_CvarRenownSmissmas != null);
    char value[8];
    g_CvarRenownSmissmas.GetDefault(value, sizeof(value));
    AssertStrEq("renown_smissmas defaults to auto", value, "auto");
}

public void RenownTest_SmissmasHatGate()
{
    int blu = view_as<int>(TFTeam_Blue);
    int red = view_as<int>(TFTeam_Red);
    AssertTrue("a BLU robot gets the hat", IsRenownSmissmasRobot(true, true, blu, false));
    AssertFalse("not outside Smissmas", IsRenownSmissmasRobot(false, true, blu, false));
    AssertFalse("not a human on BLU", IsRenownSmissmasRobot(true, false, blu, false));
    AssertFalse("not a RED bot", IsRenownSmissmasRobot(true, true, red, false));
    AssertFalse("not the Sentry Buster", IsRenownSmissmasRobot(true, true, blu, true));
}

public void RenownTest_SmissmasFestive()
{
    AssertEq("Rocket Launcher", GetRenownFestiveDefindex(18), 658);
    AssertEq("Upgradeable Rocket Launcher", GetRenownFestiveDefindex(205), 658);
    AssertEq("Minigun", GetRenownFestiveDefindex(15), 654);
    AssertEq("Scattergun", GetRenownFestiveDefindex(13), 669);
    AssertEq("Medi Gun", GetRenownFestiveDefindex(29), 663);
    AssertEq("Knife", GetRenownFestiveDefindex(4), 665);
    AssertEq("Direct Hit stays", GetRenownFestiveDefindex(127), -1);
    AssertEq("Natascha stays", GetRenownFestiveDefindex(41), -1);
    AssertEq("Soldier's Shotgun", GetRenownFestiveDefindex(10), 1141);
    AssertEq("Engineer's Shotgun", GetRenownFestiveDefindex(9), 1141);
    AssertEq("Upgradeable Knife", GetRenownFestiveDefindex(194), 665);
    AssertEq("Holy Mackerel", GetRenownFestiveDefindex(221), 999);
    AssertEq("Axtinguisher", GetRenownFestiveDefindex(38), 1000);
    AssertEq("Buff Banner", GetRenownFestiveDefindex(129), 1001);
    AssertEq("Ubersaw", GetRenownFestiveDefindex(37), 1003);
    AssertEq("Frontier Justice", GetRenownFestiveDefindex(141), 1004);
    AssertEq("Ambassador", GetRenownFestiveDefindex(61), 1006);
    AssertEq("Force-a-Nature", GetRenownFestiveDefindex(45), 1078);
    AssertEq("Flare Gun", GetRenownFestiveDefindex(39), 1081);
    AssertEq("Eyelander", GetRenownFestiveDefindex(132), 1082);
    AssertEq("Gloves of Running Urgently", GetRenownFestiveDefindex(239), 1084);
    AssertEq("Black Box", GetRenownFestiveDefindex(228), 1085);
    AssertEq("Wrangler", GetRenownFestiveDefindex(140), 1086);
    AssertEq("Chargin' Targe", GetRenownFestiveDefindex(131), 1144);
    AssertEq("Bonk! Atomic Punch", GetRenownFestiveDefindex(46), 1145);
    AssertEq("Backburner", GetRenownFestiveDefindex(40), 1146);
    // A Festive copy that plays differently, or is another item class.
    AssertEq("Sandvich stays", GetRenownFestiveDefindex(42), -1);
    AssertEq("Huntsman stays", GetRenownFestiveDefindex(56), -1);
    AssertEq("Crusader's Crossbow stays", GetRenownFestiveDefindex(305), -1);
    AssertEq("Jarate stays", GetRenownFestiveDefindex(58), -1);
    AssertEq("Sapper stays", GetRenownFestiveDefindex(735), -1);
    AssertEq("Upgradeable Sapper stays", GetRenownFestiveDefindex(736), -1);
    // Reskins stay as they are.
    AssertEq("Postal Pummeler stays", GetRenownFestiveDefindex(457), -1);
    AssertEq("Headtaker stays", GetRenownFestiveDefindex(266), -1);
    AssertEq("Robo-Sandvich stays", GetRenownFestiveDefindex(863), -1);
    AssertEq("Giger Counter stays", GetRenownFestiveDefindex(30668), -1);
    AssertEq("GRU MvM stays", GetRenownFestiveDefindex(1184), -1);
    AssertEq("a Festive weapon stays", GetRenownFestiveDefindex(658), -1);
    AssertEq("48 pairs", sizeof(g_RenownFestivePairs), 48);
    AssertEq("a model per own-model item", sizeof(g_RenownFestiveOwnModels), sizeof(g_RenownFestiveOwnModelItems));
    for (int pair = 0; pair < sizeof(g_RenownFestivePairs); pair++)
    {
        // A Festive copy never maps on again, and a weapon has one pair.
        AssertEq("Festive copies are final", GetRenownFestiveDefindex(g_RenownFestivePairs[pair][1]), -1);
        AssertEq("one pair per weapon", GetRenownFestiveDefindex(g_RenownFestivePairs[pair][0]), g_RenownFestivePairs[pair][1]);
    }
    for (int own = 0; own < sizeof(g_RenownFestiveOwnModelItems); own++)
    {
        // Each own model is a Festive target and is precached.
        bool target = false;
        for (int pair = 0; pair < sizeof(g_RenownFestivePairs); pair++)
        {
            target = target || g_RenownFestivePairs[pair][1] == g_RenownFestiveOwnModelItems[own];
        }
        AssertTrue("an own model belongs to a Festive copy", target);
        bool precached = false;
        for (int model = 0; model < sizeof(g_RenownFestiveModels); model++)
        {
            precached = precached || StrEqual(g_RenownFestiveModels[model], g_RenownFestiveOwnModels[own]);
        }
        AssertTrue("an own model is in the precache list", precached);
        AssertTrue("an own model is precached on this map", IsModelPrecached(g_RenownFestiveOwnModels[own]));
    }
    AssertEq("ten Smissmas contracts", sizeof(g_RenownSmissmasContractIds), 10);
    AssertEq("a label per contract", sizeof(g_RenownSmissmasContractItems), 10);
    AssertEq("a medal per contract", sizeof(g_RenownSmissmasContractMedals), 10);
    AssertTrue("a Smissmas id", IsRenownSmissmasContractId("smissmas-fireside"));
    AssertFalse("a season id", IsRenownSmissmasContractId("season-kill-feed"));
    AssertEq("the hat contract", FindRenownSmissmasContract("smissmas-stocking-stuffers"), 4);
    AssertStrEq("the hat", g_RenownSmissmasContractItems[4], "the Santa Hat 2026");
}

// On a live robot, when one is up: the swap changes the item definition
// only. The weapon entity, its class, its clip and ammo type stay; the
// popfile's attributes live on the weapon's own attribute list, which the
// swap does not touch. Put back after.
public void RenownTest_SmissmasFestiveLive()
{
    int checked = 0;
    for (int client = 1; client <= MaxClients && checked == 0; client++)
    {
        if (!IsClientInGame(client) || !IsFakeClient(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(TFTeam_Blue))
        {
            continue;
        }
        for (int slot = 0; slot <= 2; slot++)
        {
            int weapon = GetPlayerWeaponSlot(client, slot);
            if (weapon <= MaxClients || GetRenownFestiveDefindex(TF2_GetItemDefinitionIndexSafe(weapon)) == -1)
            {
                continue;
            }
            int before = GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex");
            char classBefore[64], classAfter[64];
            GetEntityClassname(weapon, classBefore, sizeof(classBefore));
            int clip = HasEntProp(weapon, Prop_Send, "m_iClip1") ? GetEntProp(weapon, Prop_Send, "m_iClip1") : 0;
            int ammoType = HasEntProp(weapon, Prop_Send, "m_iPrimaryAmmoType") ? GetEntProp(weapon, Prop_Send, "m_iPrimaryAmmoType") : 0;
            int quality = GetEntProp(weapon, Prop_Send, "m_iEntityQuality");
            int modelBefore = GetEntProp(weapon, Prop_Send, "m_nModelIndex");
            int worldBefore = HasEntProp(weapon, Prop_Send, "m_iWorldModelIndex") ? GetEntProp(weapon, Prop_Send, "m_iWorldModelIndex") : -1;
            AssertTrue("the swap takes", SetRenownFestiveWeapon(weapon));
            int after = GetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex");
            GetEntityClassname(weapon, classAfter, sizeof(classAfter));
            PrintToServer("[RENOWN TEST] festive live: client %d slot %d %s %d -> %d", client, slot, classBefore, before, after);
            AssertEq("now the Festive copy", after, GetRenownFestiveDefindex(before));
            AssertStrEq("same weapon class", classAfter, classBefore);
            AssertEq("same weapon in the slot", GetPlayerWeaponSlot(client, slot), weapon);
            if (HasEntProp(weapon, Prop_Send, "m_iClip1"))
            {
                AssertEq("same clip", GetEntProp(weapon, Prop_Send, "m_iClip1"), clip);
            }
            if (HasEntProp(weapon, Prop_Send, "m_iPrimaryAmmoType"))
            {
                AssertEq("same ammo type", GetEntProp(weapon, Prop_Send, "m_iPrimaryAmmoType"), ammoType);
            }
            AssertEq("same quality", GetEntProp(weapon, Prop_Send, "m_iEntityQuality"), quality);
            SetEntProp(weapon, Prop_Send, "m_iItemDefinitionIndex", before);
            SetEntProp(weapon, Prop_Send, "m_nModelIndex", modelBefore);
            if (worldBefore != -1)
            {
                SetEntProp(weapon, Prop_Send, "m_iWorldModelIndex", worldBefore);
            }
            checked++;
            break;
        }
    }
    if (checked == 0)
    {
        PrintToServer("[RENOWN TEST] festive live: no robot with a stock weapon is up, skipped");
    }
}
