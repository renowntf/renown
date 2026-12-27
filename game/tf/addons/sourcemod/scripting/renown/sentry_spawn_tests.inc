#if defined _RENOWN_SENTRY_SPAWN_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_SENTRY_SPAWN_TESTS_INCLUDED

// A carried Sentry Gun in the spawn room (#61, sentry_spawn.inc), with the
// Engineer stand-in of the weapon jobs suite, which reports the checks. The
// carry is set by hand and taken back in the same frame, so TF2 sees none of it.
// Included from weapons_jobs_server_tests.inc.

void RunRenownSentrySpawnChecks(int merc)
{
    int red = view_as<int>(TFTeam_Red);
    int sentry = CreateEntityByName("obj_sentrygun");
    int dispenser = CreateEntityByName("obj_dispenser");
    bool made = sentry > MaxClients && dispenser > MaxClients;
    NoteRenownWeaponJob("sentry in spawn: two test buildings", made, true);
    if (made)
    {
        bool saved = g_CvarSentrySpawnCarry.BoolValue;
        bool mvm = GameRules_GetProp("m_bPlayingMannVsMachine") != 0;
        g_CvarSentrySpawnCarry.SetBool(true);
        NoteRenownWeaponJob("sentry in spawn: empty hands", IsRenownSentryAtRisk(merc, red), false);
        SetRenownTestCarry(merc, sentry);
        NoteRenownWeaponJob("sentry in spawn: a carried sentry is kept", IsRenownSentryAtRisk(merc, red), mvm);
        NoteRenownWeaponJob("sentry in spawn: not in the robots' room", IsRenownSentryAtRisk(merc, view_as<int>(TFTeam_Blue)), false);
        CheckRenownSentrySpawnRoom(merc, mvm);
        g_CvarSentrySpawnCarry.SetBool(false);
        NoteRenownWeaponJob("sentry in spawn: TF2's rule with the setting off", IsRenownSentryAtRisk(merc, red), false);
        g_CvarSentrySpawnCarry.SetBool(true);
        SetRenownTestCarry(merc, dispenser);
        NoteRenownWeaponJob("sentry in spawn: a dispenser needs no help", IsRenownSentryAtRisk(merc, red), false);
        SetRenownTestCarry(merc, -1);
        g_CvarSentrySpawnCarry.SetBool(saved);
    }
    if (sentry > MaxClients)
    {
        RemoveEntity(sentry);
    }
    if (dispenser > MaxClients)
    {
        RemoveEntity(dispenser);
    }
}

// The touch of a real RED spawn room, on a map that has one.
void CheckRenownSentrySpawnRoom(int merc, bool mvm)
{
    int room = -1;
    while ((room = FindEntityByClassname(room, "func_respawnroom")) != -1)
    {
        if (GetEntProp(room, Prop_Send, "m_iTeamNum") == view_as<int>(TFTeam_Red))
        {
            NoteRenownWeaponJob("sentry in spawn: TF2's touch is skipped", view_as<int>(OnRenownSentrySpawnTouch(room, merc)), view_as<int>(mvm ? Plugin_Handled : Plugin_Continue));
            g_RenownSentrySpawnAt[merc] = 0.0;
            return;
        }
    }
    PrintToServer("[RENOWN TEST] sentry in spawn: no RED spawn room on %s", g_CurrentMap);
}

void SetRenownTestCarry(int merc, int building)
{
    SetEntPropEnt(merc, Prop_Send, "m_hCarriedObject", building);
    SetEntProp(merc, Prop_Send, "m_bCarryingObject", building > MaxClients ? 1 : 0);
}
