#if defined _RENOWN_INVASION_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_TESTS_INCLUDED

// Invasion's test commands, in a test build only (spcomp ... RENOWN_TESTS=1).
// They drive what a stand-in (a fake client named "Renown Test Merc") cannot
// do from a menu, and print what a test reads back.
//
//   sm_renown_test_invasion                 the state of every player
//   sm_renown_test_augment <#userid> <id>   buy an augmentation, as the menu
//   sm_renown_test_credits <#userid> <n>    set a robot's ledger
//   sm_renown_test_glow                     which clients the ally outline goes to
//   sm_renown_test_deploy <#userid>         run the deploy watch on the hatch
//   sm_renown_test_signs                    every robot hologram sign's yaw

void InitRenownInvasionTests()
{
    RegServerCmd("sm_renown_test_invasion", Command_RenownTestInvasion);
    RegServerCmd("sm_renown_test_augment", Command_RenownTestAugment);
    RegServerCmd("sm_renown_test_credits", Command_RenownTestCredits);
    RegServerCmd("sm_renown_test_glow", Command_RenownTestGlow);
    RegServerCmd("sm_renown_test_deploy", Command_RenownTestDeploy);
    RegServerCmd("sm_renown_test_signs", Command_RenownTestSigns);
}

int ReadRenownTestTarget()
{
    char text[16];
    GetCmdArg(1, text, sizeof(text));
    ReplaceString(text, sizeof(text), "#", "");
    return GetClientOfUserId(StringToInt(text));
}

public Action Command_RenownTestInvasion(int args)
{
    PrintToServer("[INVASION] on=%d wave=%d settled=%d streak=%d station_parts=%d signs=%d", g_RenownInvasion, g_Wave, g_RenownInvasionSettledWave, g_RenownInvasionLossStreak,
        g_RenownStationParts != null ? g_RenownStationParts.Length : 0, g_RenownTurnedSigns != null ? g_RenownTurnedSigns.Length : 0);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client))
        {
            continue;
        }
        char model[PLATFORM_MAX_PATH];
        GetRenownPlayerModel(client, model, sizeof(model));
        bool alive = IsPlayerAlive(client);
        PrintToServer("[INVASION] client=%d name=%N team=%d class=%d alive=%d robotplayer=%d giant=%d model=%s currency=%d ledger=%d augments=%d ready=%d zone=%d deploying=%d puppet=%d puppet_seen_by_self=%d carrier=%d flags=%d stats_bombs=%d stats_defenders=%d health=%d",
            client, client, GetClientTeam(client), view_as<int>(TF2_GetPlayerClass(client)), alive, IsRenownInvasionRobotPlayer(client), IsRenownGiantRobot(client), model,
            GetEntProp(client, Prop_Send, "m_nCurrency"), g_RenownInvasionCredits[client], g_RenownAugmentBits[client], g_RenownInvasionReady[client],
            IsRenownInUpgradeZone(client), IsRenownInvasionDeploying(client), HasRenownInvasionPuppet(client),
            HasRenownInvasionPuppet(client) && IsRenownInvasionPuppetViewer(EntRefToEntIndex(g_RenownPuppet[client]), client), alive && IsRenownInvasionBombCarrier(client),
            GetEntityFlags(client), g_Stats[client][Stat_BombsDeployed], g_Stats[client][Stat_DefendersDestroyed], alive ? GetClientHealth(client) : 0);
    }
    return Plugin_Handled;
}

public Action Command_RenownTestAugment(int args)
{
    int client = ReadRenownTestTarget();
    int augment = GetCmdArgInt(2);
    if (client < 1 || augment < 0 || augment >= view_as<int>(Augment_Count))
    {
        PrintToServer("[INVASION] usage: sm_renown_test_augment <#userid> <0-%d>", view_as<int>(Augment_Count) - 1);
        return Plugin_Handled;
    }
    bool bought = BuyRenownAugment(client, view_as<RenownAugment>(augment));
    PrintToServer("[INVASION] augment client=%d id=%s bought=%d credits=%d", client, g_RenownAugmentIds[augment], bought, g_RenownInvasionCredits[client]);
    return Plugin_Handled;
}

public Action Command_RenownTestCredits(int args)
{
    int client = ReadRenownTestTarget();
    if (client > 0)
    {
        SetRenownInvasionCredits(client, GetCmdArgInt(2));
        PrintToServer("[INVASION] credits client=%d ledger=%d currency=%d", client, g_RenownInvasionCredits[client], GetEntProp(client, Prop_Send, "m_nCurrency"));
    }
    return Plugin_Handled;
}

// The engine asks SetTransmit only for clients with a connection, so a test
// with stand-ins asks the same rule directly.
public Action Command_RenownTestGlow(int args)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        int glow = EntRefToEntIndex(g_RenownAllyGlow[client]);
        if (glow <= MaxClients)
        {
            continue;
        }
        char target[64];
        GetEntPropString(glow, Prop_Data, "m_target", target, sizeof(target));
        for (int viewer = 1; viewer <= MaxClients; viewer++)
        {
            if (IsClientInGame(viewer))
            {
                PrintToServer("[INVASION] glow=%d ally=%d viewer=%d team=%d sent=%d", glow, client, viewer, GetClientTeam(viewer), IsRenownAllyGlowViewer(viewer));
            }
        }
    }
    PrintToServer("[INVASION] boss_bar_ally=%d", g_RenownBarAlly);
    return Plugin_Handled;
}

public Action Command_RenownTestDeploy(int args)
{
    int client = ReadRenownTestTarget();
    int zone = FindEntityByClassname(-1, "func_capturezone");
    if (client < 1 || zone == -1)
    {
        return Plugin_Handled;
    }
    OnRenownInvasionZoneTouch(zone, client);
    PrintToServer("[INVASION] deploy client=%d zone=%d deploying=%d", client, zone, IsRenownInvasionDeploying(client));
    return Plugin_Handled;
}

public Action Command_RenownTestSigns(int args)
{
    int sign = -1;
    while ((sign = FindEntityByClassname(sign, "prop_dynamic*")) != -1)
    {
        if (!IsRenownInvasionSign(sign))
        {
            continue;
        }
        float origin[3], angles[3];
        GetEntPropVector(sign, Prop_Data, "m_vecAbsOrigin", origin);
        GetEntPropVector(sign, Prop_Data, "m_angAbsRotation", angles);
        PrintToServer("[INVASION] sign=%d yaw=%.1f x=%.1f y=%.1f z=%.1f turned=%d", sign, angles[1], origin[0], origin[1], origin[2], g_RenownTurnedSigns.FindValue(EntIndexToEntRef(sign)) != -1);
    }
    return Plugin_Handled;
}
