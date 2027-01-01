#if defined _RENOWN_EXP_ENDLESS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_ENDLESS_INCLUDED

// Free-for-all Expeditions: TF2's endless waves and the few TF2 settings an
// Expedition changes. Robots come as the wave sends them, with TF2's own
// limit on how many are alive (tf_mvm_max_invaders, which Renown never
// sets) and their own health (#147). A Gauntlet gets harder by its wave:
// charged robot odds follow it (charge.inc), and TF2's own endless upgrades
// make each wave's robots stronger.

// Endless survival: what TF2's robots get to spend each batch (TF2's own
// endless default is 120; 60 until #145 made Expeditions easier), and the
// second between two batches (TF2: 5).
#define RENOWN_ONE_WAVE_BOT_CASH 30.0
#define RENOWN_ONE_WAVE_BATCH_GAP 1.0
// TF2's robot limit when its setting cannot be read (tf_mvm_max_invaders).
#define RENOWN_TF2_MAX_INVADERS 22

ConVar g_CvarExpMaxMercs;

// TF2's values before an Expedition changed them, put back in other modes.
float g_RenownBotCashBefore = -1.0;
float g_RenownTankBoostBefore = -1.0;
float g_RenownEndlessWaitBefore = -1.0;

void CreateRenownExpeditionConVars()
{
    g_CvarExpMaxMercs = CreateConVar("renown_expedition_max_mercs", "32", "Most mercs on an Expedition server, fewer when the player slots cannot hold them and the robots. A Raid, an Escort and the other objectives take 6, or 10 with Big Squad", FCVAR_NOTIFY, true, 1.0, true, 100.0);
    CreateRenownExpeditionPublicConVars();
    // Steady money (exp_cash.inc).
    CreateRenownExpeditionCashConVars();
    InitRenownExtraCash();
    // Every merc's boosts (expedition_boosts.inc).
    CreateRenownExpeditionBoostConVars();
}

bool IsRenownExpeditionMode()
{
    return g_Mode == Mode_Expedition;
}

// What charge.inc and the other wave-scaled rules read: a Gauntlet's own
// wave, wave 1 in every other Expedition (one endless wave), the wave
// elsewhere.
int GetRenownDifficultyWave()
{
    if (!IsRenownExpeditionMode())
    {
        return g_Wave;
    }
    return IsRenownGauntletRun() ? GetRenownGauntletWave() : 1;
}

int CountRenownExpeditionMercs()
{
    int mercs;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotMerc(client))
        {
            mercs++;
        }
    }
    return mercs;
}

// The most robots TF2 keeps alive, for the player slot check.
int GetRenownTf2RobotLimit()
{
    ConVar invaders = FindConVar("tf_mvm_max_invaders");
    return invaders != null ? invaders.IntValue : RENOWN_TF2_MAX_INVADERS;
}

void SetRenownEndlessCvar(const char[] name, float value, float &before)
{
    ConVar cvar = FindConVar(name);
    if (cvar == null)
    {
        return;
    }
    if (before < 0.0)
    {
        before = cvar.FloatValue;
    }
    cvar.SetFloat(value);
}

void RestoreRenownEndlessCvar(const char[] name, float &before)
{
    ConVar cvar = FindConVar(name);
    if (cvar != null && before >= 0.0)
    {
        cvar.SetFloat(before);
    }
    before = -1.0;
}

// Right after a cleared wave, before TF2 rolls the next wave's endless
// upgrades:
//   endless survival   a slow climb, no Tank boost (an Expedition, a Raid
//   (Raid, Escort too) and an Escort remove Tanks), the next batch a second
//                      later
//   Gauntlet           TF2's own endless values
void OnRenownExpeditionWaveCleared()
{
    if (!IsRenownExpeditionMode())
    {
        return;
    }
    if (IsRenownEndlessRun())
    {
        SetRenownEndlessCvar("tf_mvm_endless_bot_cash", RENOWN_ONE_WAVE_BOT_CASH, g_RenownBotCashBefore);
        SetRenownEndlessCvar("tf_mvm_endless_tank_boost", 0.0, g_RenownTankBoostBefore);
        SetRenownEndlessCvar("tf_mvm_endless_wait_time", RENOWN_ONE_WAVE_BATCH_GAP, g_RenownEndlessWaitBefore);
        return;
    }
    RestoreRenownEndlessCvar("tf_mvm_endless_wait_time", g_RenownEndlessWaitBefore);
    if (IsRenownGauntletRun())
    {
        RestoreRenownEndlessCvar("tf_mvm_endless_bot_cash", g_RenownBotCashBefore);
        RestoreRenownEndlessCvar("tf_mvm_endless_tank_boost", g_RenownTankBoostBefore);
        return;
    }
    SetRenownEndlessCvar("tf_mvm_endless_bot_cash", 0.0, g_RenownBotCashBefore);
    SetRenownEndlessCvar("tf_mvm_endless_tank_boost", 0.0, g_RenownTankBoostBefore);
}

// An Expedition never runs out of waves: TF2's endless MvM loops the
// mission. Its switch is a cheat setting, and the engine puts every cheat
// setting back to its default when sv_cheats is turned off. On 12 Dec an
// admin turned sv_cheats on and off mid-run; the Expedition then played the
// mission's last wave, ended in a victory and changed map. Checked every
// rules tick, so it is back on long before the next wave ends. Answers
// whether it had to switch it back on.
bool KeepRenownEndlessWaves()
{
    if (g_Mode != Mode_Expedition || g_CvarMvmEndless == null || !IsRenownMvmRuntime() || GetConVarBool(g_CvarMvmEndless))
    {
        return false;
    }
    SetConVarInt(g_CvarMvmEndless, 1);
    LogMessage("Renown: TF2's endless waves were off (sv_cheats was turned off); back on, so the Expedition keeps going");
    return true;
}

// Another mode on this map: TF2's own values come back.
void RestoreRenownExpeditionCvars()
{
    RestoreRenownEndlessCvar("tf_mvm_endless_bot_cash", g_RenownBotCashBefore);
    RestoreRenownEndlessCvar("tf_mvm_endless_tank_boost", g_RenownTankBoostBefore);
    RestoreRenownEndlessCvar("tf_mvm_endless_wait_time", g_RenownEndlessWaitBefore);
}
