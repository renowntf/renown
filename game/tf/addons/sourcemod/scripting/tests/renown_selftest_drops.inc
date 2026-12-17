#if defined _RENOWN_SELFTEST_DROPS_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_DROPS_INCLUDED

// No dropped weapons (renowntf/renown#215). Once a map, when the first wave
// starts, the stand-in merc presses the drop key (dropitem) and types the old
// weapon-drop command; a second later he must still hold his weapon and the
// world must have no tf_dropped_weapon. After every wave, with dozens of
// robots killed, none may be left either.
// Included from renown_aot_selftest.sp.

bool g_DropTried;
int g_DropsMade;

void ResetDropMap()
{
    g_DropTried = false;
}

void NoteDroppedWeapon(const char[] classname)
{
    if (StrEqual(classname, "tf_dropped_weapon"))
    {
        g_DropsMade++;
    }
}

int CountDroppedWeapons()
{
    int count = 0;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "tf_dropped_weapon")) != -1)
    {
        count++;
    }
    return count;
}

void DropWaveBegan()
{
    g_DropsMade = 0;
    if (g_DropTried)
    {
        return;
    }
    int merc = GetClientOfUserId(g_MercUserId);
    if (merc <= 0 || !IsClientInGame(merc) || !IsPlayerAlive(merc))
    {
        return;
    }
    g_DropTried = true;
    int weapon = GetEntPropEnt(merc, Prop_Send, "m_hActiveWeapon");
    FakeClientCommand(merc, "dropitem");
    FakeClientCommand(merc, "sm_dropweapon");
    DataPack pack;
    CreateDataTimer(1.0, Timer_DropKeyCheck, pack, TIMER_FLAG_NO_MAPCHANGE);
    pack.WriteCell(g_MercUserId);
    pack.WriteCell(weapon > MaxClients ? EntIndexToEntRef(weapon) : INVALID_ENT_REFERENCE);
}

public Action Timer_DropKeyCheck(Handle timer, DataPack pack)
{
    pack.Reset();
    int merc = GetClientOfUserId(pack.ReadCell());
    int weapon = EntRefToEntIndex(pack.ReadCell());
    if (!g_Running || merc <= 0 || !IsClientInGame(merc) || !IsPlayerAlive(merc))
    {
        return Plugin_Stop;
    }
    bool kept = weapon != INVALID_ENT_REFERENCE && GetEntPropEnt(weapon, Prop_Send, "m_hOwnerEntity") == merc;
    int left = CountDroppedWeapons();
    Result(kept && left == 0 ? "PASS" : "FAIL", "drop-key",
        "the merc pressed the drop key and typed sm_dropweapon: weapon %s, %d dropped weapons in the world",
        kept ? "still held" : "gone", left);
    return Plugin_Stop;
}

void DropWaveResult(const char[] waveCheck)
{
    int left = CountDroppedWeapons();
    char check[48];
    FormatEx(check, sizeof(check), "%s no-dropped-weapons", waveCheck);
    Result(left == 0 ? "PASS" : "FAIL", check, "%d dropped weapons in the world (%d made by the game this wave)", left, g_DropsMade);
}
