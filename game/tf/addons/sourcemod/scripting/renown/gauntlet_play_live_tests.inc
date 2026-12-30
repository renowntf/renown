#if defined _RENOWN_GAUNTLET_PLAY_LIVE_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_PLAY_LIVE_TESTS_INCLUDED

// The second half of sm_renown_test_gauntlet (gauntlet_mission_live_tests.inc):
//   - a merc with Phoenix goes down and rises: the health one second later
//     (#877);
//   - the merc buys an upgrade at the station, and a plain jump takes it: what
//     TF2 does without the save. The merc buys it again, the game ends a stuck
//     wave, and the upgrade is still on the weapon (#879).

// Seconds after a jump until TF2 has the mercs back with their weapons.
#define RENOWN_GAUNTLET_LIVE_SETTLE 4.0

int g_GauntletLiveUpgrade;
int g_GauntletLiveWave;
RoundState g_GauntletLiveRound;

void StartRenownGauntletPlayLive()
{
    int merc = GetClientOfUserId(g_GauntletLiveMerc);
    if (merc < 1 || !IsClientInGame(merc))
    {
        NoteRenownGauntletLive("a stand-in merc is on for Phoenix", false);
        StartRenownGauntletStuckLive();
        return;
    }
    if (!IsPlayerAlive(merc))
    {
        TF2_RespawnPlayer(merc);
    }
    g_GauntletSquadUserId[merc] = GetClientUserId(merc);
    g_GauntletLocked = true;
    g_GauntletWaveLive = true;
    g_GauntletPhoenixUsed[merc] = false;
    GainRenownGauntletPerk(merc, Perk_Phoenix);
    // In the setup TF2 brings a merc back at once, in a wave it does not.
    g_GauntletLiveRound = GameRules_GetRoundState();
    GameRules_SetProp("m_iRoundState", RoundState_RoundRunning);
    ForcePlayerSuicide(merc);
    if (g_GauntletPhoenixAt[merc] <= 0.0)
    {
        // The death of a stand-in is not a merc's death (events_players.inc).
        OnRenownGauntletMercDown(merc);
    }
    NoteRenownGauntletLive("Phoenix waits for a merc who went down", g_GauntletPhoenixAt[merc] > 0.0 && !IsPlayerAlive(merc));
    CreateTimer(float(GetRenownPerkNumber(Perk_Phoenix, 1)) + 1.1, Timer_RenownGauntletLiveRise, 0, TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownGauntletLiveRise(Handle timer)
{
    GameRules_SetProp("m_iRoundState", g_GauntletLiveRound);
    int merc = GetClientOfUserId(g_GauntletLiveMerc);
    bool alive = merc > 0 && IsClientInGame(merc) && IsPlayerAlive(merc);
    int health = alive ? GetClientHealth(merc) : 0;
    int maxHealth = alive ? GetRenownClientMaxHealth(merc) : 0;
    PrintToServer("%s gauntlet live: one second after the rise: %d of %d health", RENOWN_TEST_TAG, health, maxHealth);
    NoteRenownGauntletLive("Phoenix brings the merc back at half health", alive && health == maxHealth / 2);
    if (merc > 0)
    {
        ResetRenownGauntletMerc(merc);
        g_GauntletSquadUserId[merc] = 0;
    }
    g_GauntletWaveLive = false;
    g_GauntletLocked = false;
    StartRenownGauntletStuckLive();
    return Plugin_Stop;
}

// TF2 keeps no upgrades of a bot: RememberUpgrade and ReapplyItemUpgrades
// leave when IsBot() says yes, which reads FL_FAKECLIENT. A TFBot always says
// yes, so the stand-in shops, without that flag until the end.
void StartRenownGauntletStuckLive()
{
    int merc = GetClientOfUserId(g_GauntletLiveMerc);
    bool here = merc > 0 && IsClientInGame(merc);
    if (here && !IsPlayerAlive(merc))
    {
        TF2_RespawnPlayer(merc);
    }
    bool ready = here && IsPlayerAlive(merc) && RenownGauntletUsesAttributes() && EnsureRenownBotShopUpgrades() && g_CvarMvmEndless != null;
    NoteRenownGauntletLive("a merc is at the upgrade station", ready);
    if (!ready)
    {
        EndRenownGauntletLive();
        return;
    }
    SetEntityFlags(merc, GetEntityFlags(merc) & ~FL_FAKECLIENT);
    // A Gauntlet plays endless MvM.
    g_CvarMvmEndless.BoolValue = true;
    g_GauntletLiveUpgrade = FindRenownBotShopUpgrade("damage bonus", false, 0);
    if (!BuyRenownGauntletLiveUpgrade(merc))
    {
        FinishRenownGauntletStuckLive();
        return;
    }
    // First without the save, in endless MvM: what the stuck wave did before.
    RunRenownCheatCommand("tf_mvm_jump_to_wave", "2");
    CreateTimer(RENOWN_GAUNTLET_LIVE_SETTLE, Timer_RenownGauntletLivePlain, 0, TIMER_FLAG_NO_MAPCHANGE);
}

bool BuyRenownGauntletLiveUpgrade(int merc)
{
    SetEntProp(merc, Prop_Send, "m_bInUpgradeZone", 1);
    SetEntProp(merc, Prop_Send, "m_nCurrency", RENOWN_BOT_SHOP_TEST_CASH);
    SendRenownBotShopLive(merc, "MvM_UpgradesBegin");
    SendRenownBotShopLiveUpgrade(merc, 0, g_GauntletLiveUpgrade, 1);
    SendRenownBotShopLive(merc, "MvM_UpgradesDone");
    SetEntProp(merc, Prop_Send, "m_bInUpgradeZone", 0);
    bool bought = ReadRenownGauntletLiveUpgrade("bought") != 0.0;
    NoteRenownGauntletLive("the merc bought an upgrade", bought);
    return bought;
}

// The upgrade on the merc's first weapon, 0.0 when it is not there.
float ReadRenownGauntletLiveUpgrade(const char[] when)
{
    float value = 0.0;
    int merc = GetClientOfUserId(g_GauntletLiveMerc);
    int weapon = merc > 0 && IsClientInGame(merc) ? GetPlayerWeaponSlot(merc, 0) : -1;
#if defined _tf2attributes_included
    if (weapon != -1 && g_GauntletLiveUpgrade != -1)
    {
        Address attribute = TF2Attrib_GetByName(weapon, g_BotShopAttribute[g_GauntletLiveUpgrade]);
        value = attribute != Address_Null ? TF2Attrib_GetValue(attribute) : 0.0;
    }
#endif
    PrintToServer("%s gauntlet live: %s: wave %d, weapon %d, %s %.2f, cash %d", RENOWN_TEST_TAG, when, ReadRenownMvmCurrentWave(), weapon, g_GauntletLiveUpgrade != -1 ? g_BotShopAttribute[g_GauntletLiveUpgrade] : "none", value, merc > 0 ? RenownBotShopLiveCash(merc) : -1);
    return value;
}

public Action Timer_RenownGauntletLivePlain(Handle timer)
{
    NoteRenownGauntletLive("a jump without the save takes the upgrade, so this check can see it", ReadRenownGauntletLiveUpgrade("after a plain jump") == 0.0);
    int merc = GetClientOfUserId(g_GauntletLiveMerc);
    if (merc < 1 || !IsClientInGame(merc) || !IsPlayerAlive(merc) || !BuyRenownGauntletLiveUpgrade(merc))
    {
        NoteRenownGauntletLive("the merc is ready for a stuck wave", false);
        FinishRenownGauntletStuckLive();
        return Plugin_Stop;
    }
    g_GauntletLiveWave = ReadRenownMvmCurrentWave();
    EndRenownGauntletStuckWave();
    CreateTimer(RENOWN_GAUNTLET_LIVE_SETTLE, Timer_RenownGauntletLiveStuck, 0, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

public Action Timer_RenownGauntletLiveStuck(Handle timer)
{
    float value = ReadRenownGauntletLiveUpgrade("after a stuck wave");
    NoteRenownGauntletLive("a stuck wave goes on to the next wave", ReadRenownMvmCurrentWave() == g_GauntletLiveWave + 1);
    NoteRenownGauntletLive("the merc keeps the upgrade after a stuck wave", value != 0.0);
    FinishRenownGauntletStuckLive();
    return Plugin_Stop;
}

void FinishRenownGauntletStuckLive()
{
    int merc = GetClientOfUserId(g_GauntletLiveMerc);
    if (merc > 0 && IsClientInGame(merc))
    {
        SetEntityFlags(merc, GetEntityFlags(merc) | FL_FAKECLIENT);
    }
    EndRenownGauntletLive();
}
