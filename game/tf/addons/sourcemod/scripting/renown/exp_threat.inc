#if defined _RENOWN_EXP_THREAT_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_THREAT_INCLUDED

// Free-for-all Expeditions: threat and what it does to the robots. The rules
// themselves are in exp_rules.inc. TF2's round is never reset or jumped to
// change difficulty (that respawns everyone): threat works on the robots as
// they come, through TF2's own settings and Renown's own scaling.
//
//   health        threat step x Big Squad factor, as less damage taken
//   charge odds   charge.inc rolls by threat instead of the wave
//   at once       tf_mvm_max_invaders, which TF2 checks before every spawn
//   giants        a share of stock robots comes as a giant from some threat
//   TF2 endless   bot upgrade cash and Tank health follow threat, not waves
//
// A plain Expedition is endless survival (#88): it has no threat levels.
// Threat stays at 1, so the robots there scale only with the mercs present
// (robots at once, Big Squad health), and TF2's endless bot upgrades rise
// slowly with time.

// Endless survival: what TF2's robots get to spend each batch (TF2's own
// endless default is 120), and the second between two batches (TF2: 5).
#define RENOWN_ONE_WAVE_BOT_CASH 60.0
#define RENOWN_ONE_WAVE_BATCH_GAP 1.0

#define RENOWN_THREAT_GIANT_SCALE 1.75
#define RENOWN_THREAT_GIANT_HEALTH 4.0

ConVar g_CvarExpMaxMercs;
ConVar g_CvarExpRobotCap;
ConVar g_CvarExpRobotBase;
ConVar g_CvarExpRobotsPerMerc;
ConVar g_CvarExpThreatRobotEvery;
ConVar g_CvarExpThreatBase;
ConVar g_CvarExpThreatPerMerc;
ConVar g_CvarExpThreatHealthStep;
ConVar g_CvarExpGiantThreat;
ConVar g_CvarExpGiantStep;
ConVar g_CvarExpGiantCap;

int g_RenownThreat = 1;
int g_RenownRobotsAtOnce;
// A stock robot this plugin made a giant for this life.
bool g_RenownThreatGiant[MAXPLAYERS + 1];
// TF2's values before an Expedition changed them, put back in other modes.
int g_RenownInvadersBefore = -1;
float g_RenownBotCashBefore = -1.0;
float g_RenownTankBoostBefore = -1.0;
float g_RenownEndlessWaitBefore = -1.0;

void CreateRenownExpeditionConVars()
{
    g_CvarExpMaxMercs = CreateConVar("renown_expedition_max_mercs", "10", "Most mercs on an Expedition server (6 unless the window runs Big Squad)", FCVAR_NOTIFY, true, 1.0, true, 100.0);
    g_CvarExpRobotCap = CreateConVar("renown_expedition_robot_cap", "24", "Most Expedition robots at once", FCVAR_NOTIFY, true, 1.0, true, 64.0);
    g_CvarExpRobotBase = CreateConVar("renown_expedition_robot_base", "5", "Expedition robots at once with no mercs: base + per merc x mercs", FCVAR_NOTIFY, true, 1.0, true, 64.0);
    g_CvarExpRobotsPerMerc = CreateConVar("renown_expedition_robots_per_merc", "3", "Expedition robots at once added by each merc present", FCVAR_NOTIFY, true, 0.0, true, 16.0);
    g_CvarExpThreatRobotEvery = CreateConVar("renown_expedition_threat_robot_every", "4", "One more robot at once for every this many threat levels; 0 off", FCVAR_NOTIFY, true, 0.0, true, 100.0);
    g_CvarExpThreatBase = CreateConVar("renown_expedition_threat_base", "6", "Threat ceiling before the mercs: base + per merc x mercs", FCVAR_NOTIFY, true, 1.0, true, 1000.0);
    g_CvarExpThreatPerMerc = CreateConVar("renown_expedition_threat_per_merc", "2", "Threat ceiling added by each merc present", FCVAR_NOTIFY, true, 0.0, true, 100.0);
    g_CvarExpThreatHealthStep = CreateConVar("renown_expedition_threat_health_step", "0.05", "Robot health added per threat level past 1 (0.05 = +5%)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarExpGiantThreat = CreateConVar("renown_expedition_giant_threat", "5", "Threat from which stock robots can come as giants", FCVAR_NOTIFY, true, 1.0, true, 1000.0);
    g_CvarExpGiantStep = CreateConVar("renown_expedition_giant_step", "10", "Giants per thousand stock robots added per threat level", FCVAR_NOTIFY, true, 0.0, true, 1000.0);
    g_CvarExpGiantCap = CreateConVar("renown_expedition_giant_cap", "150", "Most giants per thousand stock robots", FCVAR_NOTIFY, true, 0.0, true, 1000.0);
    CreateRenownExpeditionPublicConVars();
}

bool IsRenownThreatActive()
{
    return g_Mode == Mode_Expedition;
}

int GetRenownThreat()
{
    return g_RenownThreat;
}

// What charge.inc and the other wave-scaled rules read: threat in an
// Expedition, the wave elsewhere.
int GetRenownDifficultyWave()
{
    return IsRenownThreatActive() ? g_RenownThreat : g_Wave;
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

int GetRenownThreatCeilingNow()
{
    return RenownThreatCeiling(CountRenownExpeditionMercs(), g_CvarExpThreatBase.IntValue, g_CvarExpThreatPerMerc.IntValue);
}

void SetRenownThreat(int threat, const char[] why)
{
    if (threat == g_RenownThreat)
    {
        return;
    }
    RenownTrace("threat", "threat=%d from=%d why=%s ceiling=%d mercs=%d", threat, g_RenownThreat, why, GetRenownThreatCeilingNow(), CountRenownExpeditionMercs());
    g_RenownThreat = threat;
    ApplyRenownRobotsAtOnce();
    NoteRenownSessionsThreat(threat);
}

// A new map, or a new run: threat starts at 1.
void ResetRenownThreat()
{
    g_RenownThreat = 1;
    ApplyRenownRobotsAtOnce();
}

void OnRenownThreatWaveStarted()
{
    if (!IsRenownThreatActive())
    {
        return;
    }
    // A Gauntlet's threat is its depth: one higher per cleared wave, with no
    // ceiling, never lower (gauntlet_rules.inc).
    if (IsRenownGauntletRun())
    {
        SetRenownThreat(RenownGauntletThreat(GetRenownGauntletDepth()), "gauntlet");
        NoteRenownSessionsThreat(g_RenownThreat);
        ApplyRenownRobotsAtOnce();
        return;
    }
    // Endless survival has no threat levels.
    if (IsRenownOneWaveRun())
    {
        SetRenownThreat(1, "endless");
        ApplyRenownRobotsAtOnce();
        return;
    }
    SetRenownThreat(RenownThreatAtWaveStart(g_RenownThreat, GetRenownThreatCeilingNow()), "wave_start");
    // The mercs here now saw this threat.
    NoteRenownSessionsThreat(g_RenownThreat);
    ApplyRenownRobotsAtOnce();
}

// completedWave: the 1-based wave just cleared, which is also TF2's 0-based
// index of the wave it starts next.
void OnRenownThreatWaveCleared(int completedWave)
{
    if (!IsRenownThreatActive())
    {
        return;
    }
    if (IsRenownGauntletRun())
    {
        SetRenownThreat(RenownGauntletThreat(GetRenownGauntletDepth()), "gauntlet_clear");
    }
    else if (IsRenownOneWaveRun())
    {
        SetRenownThreat(1, "endless");
    }
    else
    {
        SetRenownThreat(RenownThreatAfterClear(g_RenownThreat, GetRenownThreatCeilingNow()), "wave_clear");
    }
    ApplyRenownEndlessEscalation(completedWave);
}

// A merc came or went. An empty server starts again at threat 1.
void OnRenownThreatMercsChanged()
{
    if (!IsRenownThreatActive())
    {
        return;
    }
    // A Gauntlet's threat belongs to its run, which ends when its squad goes.
    if (CountRenownExpeditionMercs() == 0 && g_RenownThreat != 1 && !IsRenownGauntletRun())
    {
        SetRenownThreat(1, "empty");
        return;
    }
    ApplyRenownRobotsAtOnce();
}

int ComputeRenownRobotsAtOnce()
{
    return RenownRobotsAtOnce(CountRenownExpeditionMercs(), g_RenownThreat, g_CvarExpRobotBase.IntValue, g_CvarExpRobotsPerMerc.IntValue, g_CvarExpRobotCap.IntValue, g_CvarExpThreatRobotEvery.IntValue, MaxClients, g_CvarExpMaxMercs.IntValue);
}

// TF2 waits to spawn the next robot group while BLU has this many players.
void ApplyRenownRobotsAtOnce()
{
    ConVar invaders = FindConVar("tf_mvm_max_invaders");
    if (invaders == null || !IsRenownThreatActive())
    {
        return;
    }
    if (g_RenownInvadersBefore == -1)
    {
        g_RenownInvadersBefore = invaders.IntValue;
    }
    int robots = ComputeRenownRobotsAtOnce();
    if (robots != g_RenownRobotsAtOnce || invaders.IntValue != robots)
    {
        g_RenownRobotsAtOnce = robots;
        invaders.SetInt(robots);
        RenownTrace("robots_at_once", "robots=%d mercs=%d threat=%d", robots, CountRenownExpeditionMercs(), g_RenownThreat);
    }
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

// Before TF2 rolls the next wave's endless upgrades (right after the
// mvm_wave_complete event): what the bots buy and the Tank's health follow
// threat, not how many waves the server has run.
void ApplyRenownEndlessEscalation(int nextWaveIndex)
{
    if (IsRenownOneWaveRun())
    {
        // Endless survival: a slow climb with no threat, no Tank boost (an
        // Expedition removes Tanks), and the next batch a second later.
        SetRenownEndlessCvar("tf_mvm_endless_bot_cash", RENOWN_ONE_WAVE_BOT_CASH, g_RenownBotCashBefore);
        SetRenownEndlessCvar("tf_mvm_endless_tank_boost", 0.0, g_RenownTankBoostBefore);
        SetRenownEndlessCvar("tf_mvm_endless_wait_time", RENOWN_ONE_WAVE_BATCH_GAP, g_RenownEndlessWaitBefore);
        return;
    }
    RestoreRenownEndlessCvar("tf_mvm_endless_wait_time", g_RenownEndlessWaitBefore);
    SetRenownEndlessCvar("tf_mvm_endless_bot_cash", RenownEndlessPerWave(g_RenownThreat, nextWaveIndex, RENOWN_ENDLESS_BOT_CASH), g_RenownBotCashBefore);
    SetRenownEndlessCvar("tf_mvm_endless_tank_boost", RenownEndlessPerWave(g_RenownThreat, nextWaveIndex, RENOWN_ENDLESS_TANK_BOOST), g_RenownTankBoostBefore);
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

void RestoreRenownEndlessCvar(const char[] name, float &before)
{
    ConVar cvar = FindConVar(name);
    if (cvar != null && before >= 0.0)
    {
        cvar.SetFloat(before);
    }
    before = -1.0;
}

// Another mode on this map: TF2's own values come back.
void RestoreRenownThreatCvars()
{
    ConVar invaders = FindConVar("tf_mvm_max_invaders");
    if (invaders != null && g_RenownInvadersBefore != -1)
    {
        invaders.SetInt(g_RenownInvadersBefore);
    }
    g_RenownInvadersBefore = -1;
    g_RenownRobotsAtOnce = 0;
    RestoreRenownEndlessCvar("tf_mvm_endless_bot_cash", g_RenownBotCashBefore);
    RestoreRenownEndlessCvar("tf_mvm_endless_tank_boost", g_RenownTankBoostBefore);
    RestoreRenownEndlessCvar("tf_mvm_endless_wait_time", g_RenownEndlessWaitBefore);
}

// How much tougher this robot is: threat x Big Squad, x more for a giant
// this plugin made. 1.0 outside an Expedition.
float GetRenownThreatArmor(int bot)
{
    if (!IsRenownThreatActive() || !IsThreatClient(bot))
    {
        return 1.0;
    }
    float armor = RenownThreatHealthFactor(g_RenownThreat, g_CvarExpThreatHealthStep.FloatValue) * RenownSquadHealthFactor(CountRenownExpeditionMercs());
    if (g_RenownThreatGiant[bot])
    {
        armor *= RENOWN_THREAT_GIANT_HEALTH;
    }
    return armor;
}

// OnTakeDamage: a robot takes less damage, which is more health without
// touching what the mission, a charge class or TF2 set as its maximum.
bool ApplyRenownThreatArmor(int victim, float &damage)
{
    float armor = GetRenownThreatArmor(victim);
    if (armor <= 1.0)
    {
        return false;
    }
    damage /= armor;
    return true;
}

// From the robot's spawn, before it is placed: a stock robot can come as a
// giant. Returns true when it did.
bool RollRenownThreatGiant(int bot)
{
    g_RenownThreatGiant[bot] = false;
    if (!IsRenownThreatActive() || IsRenownGiantRobot(bot) || IsRenownTierExempt(bot))
    {
        return false;
    }
    int perMille = RenownThreatGiantPerMille(g_RenownThreat, g_CvarExpGiantThreat.IntValue, g_CvarExpGiantStep.IntValue, g_CvarExpGiantCap.IntValue);
    if (perMille <= 0 || GetRandomInt(1, 1000) > perMille)
    {
        return false;
    }
    g_RenownThreatGiant[bot] = true;
    SetEntProp(bot, Prop_Send, "m_bIsMiniBoss", 1);
    char scaleText[32];
    FormatEx(scaleText, sizeof(scaleText), "%.3f 0", RENOWN_THREAT_GIANT_SCALE);
    SetVariantString(scaleText);
    AcceptEntityInput(bot, "SetModelScale");
    RenownTrace("threat_giant", "bot=%d threat=%d", bot, g_RenownThreat);
    return true;
}

void ResetRenownThreatClient(int client)
{
    g_RenownThreatGiant[client] = false;
}
