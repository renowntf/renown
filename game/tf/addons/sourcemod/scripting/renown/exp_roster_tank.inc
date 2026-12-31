#if defined _RENOWN_EXP_ROSTER_TANK_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_ROSTER_TANK_INCLUDED

// The Full Roster's Tank: one Tank in batch 5, on the track and with the
// "destroyed" relay of the stock mission's first Tank. Defend the Fort has it
// (#185): it hurts the fort as it drives by (sidequest/fort.inc). Plain
// Expeditions have no Tanks (#161), so there it is off until
// renown_expedition_roster_tank 1, from the next map. It cannot end the run,
// which is why Expeditions remove every other Tank (exp_tanks.inc):
//   - it is written without OnBombDroppedOutput, the only thing that opens
//     the hatch when a Tank gets there
//   - at the end of its track it leaves, and it leaves after
//     renown_expedition_roster_tank_seconds wherever it is
//   - TF2's lines about a Tank at the hatch are not played
// A map without a Tank in its missions (Mannhattan) gets no Tank, and Raid,
// Escort and Civilian runs, which play the roster too, stay without one.

#define RENOWN_ROSTER_TANK_WAIT 30
#define RENOWN_ROSTER_TANK_CASH 300
#define RENOWN_ROSTER_TANK_PLANTED "Announcer.MVM_Tank_Planted"
#define RENOWN_ROSTER_TANK_DEPLOYING "Announcer.MVM_Tank_Alert_Deploying"

ConVar g_CvarRosterTank;
ConVar g_CvarRosterTankHealth;
ConVar g_CvarRosterTankSpeed;
ConVar g_CvarRosterTankSeconds;

// What the stock mission tells about its first Tank.
char g_RenownRosterTankTrack[RENOWN_ROSTER_SPOT_LENGTH];
char g_RenownRosterTankName[RENOWN_ROSTER_SPOT_LENGTH];
char g_RenownRosterTankKilledTarget[RENOWN_ROSTER_SPOT_LENGTH];
char g_RenownRosterTankKilledAction[RENOWN_ROSTER_SPOT_LENGTH];
// The Tank blocks read so far, and whether only they are read.
int g_RenownRosterTanksRead;
bool g_RenownRosterTankOnly;

void InitRenownRosterTank()
{
    g_CvarRosterTank = CreateConVar("renown_expedition_roster_tank", "0", "Plain Expeditions have no Tanks (0), or their Full Roster sends one a loop, which cannot open the hatch (1). Defend the Fort always has it. From the next map", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarRosterTankHealth = CreateConVar("renown_expedition_roster_tank_health", "15000", "The health of the Full Roster's Tank before TF2 and Renown scale it. From the next map", FCVAR_NOTIFY, true, 1000.0, true, 100000.0);
    g_CvarRosterTankSpeed = CreateConVar("renown_expedition_roster_tank_speed", "75", "The speed of the Full Roster's Tank; TF2's Tanks drive at 75. From the next map", FCVAR_NOTIFY, true, 10.0, true, 300.0);
    g_CvarRosterTankSeconds = CreateConVar("renown_expedition_roster_tank_seconds", "240", "The Full Roster's Tank leaves after this many seconds, destroyed or not", FCVAR_NOTIFY, true, 30.0, true, 1800.0);
}

// The pure rule: the runs that play the roster. Every endless one, and a Fort,
// which ends by its clock but has its robots and its Tank from here.
bool RenownPlaysRoster(bool expedition, RenownObjective objective)
{
    return RenownIsEndlessRun(expedition, objective) || (expedition && objective == RenownObjective_Fort);
}

// The pure rule: a Fort, or a plain Expedition with the setting on, on a map
// whose missions have a Tank.
bool RenownRosterTankFits(bool enabled, RenownObjective objective, bool track)
{
    return track && (objective == RenownObjective_Fort || (enabled && objective == RenownObjective_None));
}

bool WantsRenownRosterTank()
{
    return RenownRosterTankFits(g_CvarRosterTank != null && g_CvarRosterTank.BoolValue, GetRenownRunObjective(), g_RenownRosterTankTrack[0] != '\0');
}

// ---- Reading the track -----------------------------------------------------

void ResetRenownRosterTankTrack()
{
    g_RenownRosterTankTrack[0] = '\0';
    g_RenownRosterTankName[0] = '\0';
    g_RenownRosterTankKilledTarget[0] = '\0';
    g_RenownRosterTankKilledAction[0] = '\0';
    g_RenownRosterTanksRead = 0;
    g_RenownRosterTankOnly = false;
}

// The day's mission may have no Tank on a map that has a track: the map's own
// mission names it then.
void ReadRenownRosterOtherTrack(const char[] loadName)
{
    if (g_RenownRosterTankTrack[0] != '\0' || StrEqual(loadName, g_CurrentMap, false))
    {
        return;
    }
    ResetRenownRosterTankTrack();
    g_RenownRosterDepth = 0;
    g_RenownRosterKey[0] = '\0';
    g_RenownRosterTankOnly = true;
    ReadRenownRosterFile(g_CurrentMap);
    g_RenownRosterTankOnly = false;
}

bool IsRenownRosterTankPath(int depth)
{
    return IsRenownRosterPath(depth, "Wave", "WaveSpawn") && StrEqual(g_RenownRosterPath[3], "Tank", false);
}

void OpenRenownRosterTankBlock()
{
    if (IsRenownRosterTankPath(4))
    {
        g_RenownRosterTanksRead++;
    }
}

// True when the key is the Tank's, or when only the Tank is read.
bool ReadRenownRosterTankValue(const char[] key, const char[] value)
{
    bool tank = IsRenownRosterTankPath(4);
    bool killed = IsRenownRosterTankPath(5) && StrEqual(g_RenownRosterPath[4], "OnKilledOutput", false);
    if ((!tank && !killed) || g_RenownRosterTanksRead != 1)
    {
        return g_RenownRosterTankOnly;
    }
    if (tank && StrEqual(key, "StartingPathTrackNode", false))
    {
        strcopy(g_RenownRosterTankTrack, sizeof(g_RenownRosterTankTrack), value);
    }
    else if (tank && StrEqual(key, "Name", false))
    {
        strcopy(g_RenownRosterTankName, sizeof(g_RenownRosterTankName), value);
    }
    else if (killed && StrEqual(key, "Target", false))
    {
        strcopy(g_RenownRosterTankKilledTarget, sizeof(g_RenownRosterTankKilledTarget), value);
    }
    else if (killed && StrEqual(key, "Action", false))
    {
        strcopy(g_RenownRosterTankKilledAction, sizeof(g_RenownRosterTankKilledAction), value);
    }
    return true;
}

// ---- Writing the Tank ------------------------------------------------------

void WriteRenownRosterTank(File file)
{
    OpenRenownRosterSpawn(file, "roster_tank", RENOWN_ROSTER_KINDS, 1, 1, 1, RENOWN_ROSTER_TANK_WAIT, 0, RENOWN_ROSTER_TANK_CASH);
    file.WriteLine("\t\t\tTank");
    file.WriteLine("\t\t\t{");
    // Some maps look for the Tank by its stock name.
    file.WriteLine("\t\t\t\tName \"%s\"", g_RenownRosterTankName[0] != '\0' ? g_RenownRosterTankName : "tankboss");
    file.WriteLine("\t\t\t\tHealth %d", g_CvarRosterTankHealth.IntValue);
    file.WriteLine("\t\t\t\tSpeed %d", g_CvarRosterTankSpeed.IntValue);
    file.WriteLine("\t\t\t\tStartingPathTrackNode \"%s\"", g_RenownRosterTankTrack);
    if (g_RenownRosterTankKilledTarget[0] != '\0' && g_RenownRosterTankKilledAction[0] != '\0')
    {
        file.WriteLine("\t\t\t\tOnKilledOutput { Target \"%s\" Action \"%s\" }", g_RenownRosterTankKilledTarget, g_RenownRosterTankKilledAction);
    }
    file.WriteLine("\t\t\t}");
    file.WriteLine("\t\t}");
}

// ---- The Tank in the run ---------------------------------------------------

// True while TF2 plays a roster with a Tank: it is the one Tank an
// Expedition keeps. A stock mission's Tank opens the hatch.
bool IsRenownRosterTankRun()
{
    RenownObjective objective = GetRenownRunObjective();
    return g_RenownRosterTank && g_Mode == Mode_Expedition && (objective == RenownObjective_None || objective == RenownObjective_Fort) && IsRenownRosterLoaded();
}

// The popfile TF2 really loaded is this map's roster.
bool IsRenownRosterLoaded()
{
    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_iszMvMPopfileName"))
    {
        return false;
    }
    char loaded[PLATFORM_MAX_PATH], roster[RENOWN_MAX_RUN_MISSION];
    GetEntPropString(objective, Prop_Send, "m_iszMvMPopfileName", loaded, sizeof(loaded));
    NormalizeRenownPopfile(loaded, sizeof(loaded));
    StripRenownBotsName(loaded);
    FormatRenownRosterName(g_CurrentMap, roster, sizeof(roster));
    return StrEqual(loaded, roster, false);
}

// From HandleRenownExpeditionTankCreated (exp_tanks.inc), for a Tank only.
void StartRenownRosterTank(int tank)
{
    LogMessage("Renown Full Roster: the Tank is on its track on %s", g_CurrentMap);
    CreateTimer(g_CvarRosterTankSeconds.FloatValue, Timer_RenownRosterTankLeaves, EntIndexToEntRef(tank), TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownRosterTankLeaves(Handle timer, any ref)
{
    int tank = EntRefToEntIndex(ref);
    if (tank != INVALID_ENT_REFERENCE && IsValidEntity(tank) && IsRenownRosterTankRun())
    {
        RemoveRenownRosterTank(tank, "its time was up");
    }
    return Plugin_Stop;
}

// TF2 takes it off the wave bar as it goes, as for exp_tanks.inc.
void RemoveRenownRosterTank(int tank, const char[] reason)
{
    LogMessage("Renown Full Roster: the Tank left %s, %s", g_CurrentMap, reason);
    RemoveEntity(tank);
}

// TF2's lines about a Tank at the hatch. The last one says it is done there:
// the Tank leaves on the next frame. True: do not play the line.
bool HandleRenownRosterTankAlert(const char[] sound)
{
    bool planted = StrContains(sound, RENOWN_ROSTER_TANK_PLANTED, false) == 0;
    if ((!planted && StrContains(sound, RENOWN_ROSTER_TANK_DEPLOYING, false) != 0) || !IsRenownRosterTankRun())
    {
        return false;
    }
    if (planted)
    {
        RequestFrame(Frame_RenownRosterTankDone);
    }
    return true;
}

public void Frame_RenownRosterTankDone(any data)
{
    if (!IsRenownRosterTankRun())
    {
        return;
    }
    int tank = FindEntityByClassname(-1, "tank_boss");
    if (tank != -1)
    {
        RemoveRenownRosterTank(tank, "at the end of its track");
    }
}
