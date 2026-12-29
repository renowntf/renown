#if defined _RENOWN_SQ_ADAPTER_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_ADAPTER_INCLUDED

// The side quests' one door into Renown's own state. The other files under
// renown/sidequest/ call these and Renown's chat (RenownChatAll), its
// announcement (ShowRenownAnnouncement) and its trace (RenownTrace), and
// nothing else, so a port maps this file and those three.

#define SQ_SOUND_START "player/cyoa_pda_beep8.wav"
#define SQ_SOUND_SUCCESS "mvm/mvm_bought_upgrade.wav"
#define SQ_SOUND_FAIL "ui/notification_alert.wav"

// Annotation ids, clear of Renown's others (74100 to about 77700): each
// marker takes a block of MAXPLAYERS + 1, one id per viewer (0 to 2 the
// Engineers, 4 a zone, 5 the fort, 6 and 7 the kinds of more.inc).
#define SQ_ANNOTATION_BASE 78000
// Robot markers: one per Engineer, then one for a zone, one for the fort and
// one for the kinds of more.inc.
#define SQ_MAX_MARKERS 6
// Engineer class health, the base of the max health bonus.
#define SQ_ENGINEER_CLASS_HEALTH 125

// How often the side quests tick; labels and rings redraw every other tick.
#define SQ_TICK 0.5
#define SQ_LABEL_LIFETIME 1.5

// A test build's live check (sidequest_tests.inc) plays the quests with no
// real run, as a plain Expedition or a Civilian run, and only logs the run
// outcome it would play.
#define SQ_TEST_OFF 0
#define SQ_TEST_PLAIN 1
#define SQ_TEST_CIVILIAN 2
#define SQ_TEST_FORT 3
int g_SqTestRun = SQ_TEST_OFF;

int g_SqTicks;
int g_SqMarkerRefs[SQ_MAX_MARKERS];
float g_SqRobotSpawns[RENOWN_ESCORT_MAX_SPAWNS][3];
int g_SqRobotSpawnCount;

#include "renown/sidequest/adapter_fort.inc"
#include "renown/sidequest/adapter_more.inc"

void SqAdapterMapStart()
{
    for (int slot = 0; slot < SQ_MAX_MARKERS; slot++)
    {
        g_SqMarkerRefs[slot] = INVALID_ENT_REFERENCE;
    }
    g_SqRobotSpawnCount = 0;
}

// Labels and rings are redrawn on this tick.
bool SqLabelsDue()
{
    return g_SqTicks % 2 == 0;
}

// ---- The run ------------------------------------------------------------------

bool SqRunLive()
{
    return g_RunActive || g_SqTestRun != SQ_TEST_OFF;
}

// An Expedition with no run objective (Raid, Escort, Gauntlet, Civilian, Fort).
bool SqIsPlainExpedition()
{
    if (g_SqTestRun != SQ_TEST_OFF)
    {
        return g_SqTestRun == SQ_TEST_PLAIN;
    }
    return g_Mode == Mode_Expedition && GetRenownRunObjective() == RenownObjective_None;
}

bool SqIsCivilianRun()
{
    if (g_SqTestRun != SQ_TEST_OFF)
    {
        return g_SqTestRun == SQ_TEST_CIVILIAN;
    }
    return GetRenownRunObjective() == RenownObjective_Civilian;
}

// The robots are out: the wave runs.
bool SqWaveRunning()
{
    return g_SqTestRun != SQ_TEST_OFF || !IsRenownMvmRuntime() || GameRules_GetRoundState() == RoundState_RoundRunning;
}

// The Civilian or the Fort mission is won: the run ends as a win.
void SqWinRun(const char[] reason)
{
    if (g_SqTestRun)
    {
        LogMessage("Renown test build: the run would end as won (%s)", reason);
        return;
    }
    EndRenownRunAsWin(reason);
}

// The Civilian's or the Fort's wave is lost: it starts again and the run goes on (#239).
void SqLoseWave(const char[] reason)
{
    if (g_SqTestRun)
    {
        LogMessage("Renown test build: the wave would start again (%s)", reason);
        return;
    }
    EndRenownRunAsLoss(reason);
}

// The map cannot host the Civilian's Engineers now.
void SqHoldCivilian(const char[] reason)
{
    if (!g_SqTestRun)
    {
        HoldRenownObjective(RenownObjective_Civilian, reason);
    }
}

// "Renown <what> on <map>: <detail>", for the server log.
void SqLog(const char[] what, const char[] format, any ...)
{
    char detail[192];
    VFormat(detail, sizeof(detail), format, 3);
    LogMessage("Renown %s on %s: %s", what, g_CurrentMap, detail);
}

// ---- Players ------------------------------------------------------------------

int SqMercTeam()
{
    return RenownMercTeam();
}

int SqRobotTeam()
{
    return RenownRobotTeam();
}

bool SqIsLivingMerc(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && IsPlayerAlive(client)
        && GetClientTeam(client) == RenownMercTeam() && IsRenownPlayer(client);
}

bool SqIsLivingRobot(int client)
{
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && IsPlayerAlive(client)
        && GetClientTeam(client) == RenownRobotTeam();
}

// The squad the robots scale to, at least one.
int SqSquadSize()
{
    int squad = CountRenownScaleSquad();
    return squad < 1 ? 1 : squad;
}

// Pays every merc; returns the XP each got.
int SqPayTeam(int xp, const char[] sound)
{
    return PayRenownRedTeamXp(xp, sound);
}

// A friendly bot of the side quests: Renown leaves it out of the squad,
// the squad fill and the bot shop, as it does the Defender Bots.
void SqMarkFriendlyBot(int client)
{
    g_DefenderBot[client] = true;
}

// The protected Engineers look like the standing "Protect the Engineers"
// ones: the Civilian's model from the game's files, on the Engineer's
// animations, as the Escort's Courier wears it.
void SqDressFriendly(int client)
{
    SetRenownCivilianModel(client);
}

// TF2's boss bar through the shared objective health bar (objective_hud.inc,
// #189), which shows the thing to protect with the least health left. An id,
// 0 when every slot of the bar is taken.
int SqBarAdd(const char[] name, int most)
{
    return RegisterObjectiveHealth(name, ObjectiveHealth_Protect, most);
}

void SqBarSet(int id, int health)
{
    if (id != 0)
    {
        SetObjectiveHealth(id, health);
    }
}

void SqBarClear(int id)
{
    if (id != 0)
    {
        ClearObjectiveHealth(id);
    }
}

void SqSetMaxHealth(int client, int health, int classHealth = SQ_ENGINEER_CLASS_HEALTH)
{
    bool attributes = false;
#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        TF2Attrib_SetByName(client, "max health additive bonus", float(health - classHealth));
        TF2Attrib_ClearCache(client);
        attributes = true;
    }
#endif
    if (!attributes)
    {
        char code[96];
        FormatEx(code, sizeof(code), "self.AddCustomAttribute(\"max health additive bonus\", %d, -1)", health - classHealth);
        SetVariantString(code);
        AcceptEntityInput(client, "RunScriptCode");
    }
    if (HasEntProp(client, Prop_Data, "m_iMaxHealth"))
    {
        SetEntProp(client, Prop_Data, "m_iMaxHealth", health);
    }
    SetEntityHealth(client, health);
}

// ---- Places -------------------------------------------------------------------

// An open spot on the map: the nav spots the robots use, else a spot on the
// mercs' side.
bool SqFindSpot(float origin[3])
{
    return FindRandomRenownNavSpawnOrigin(origin) || FindRandomDefenderSpawnOrigin(origin);
}

// A spot a merc walks to: the same rule as Renown's extraction Teleporter.
bool SqFindTripSpot(float origin[3])
{
    return FindRenownExtractionOrigin(origin) || SqFindSpot(origin);
}

void SqReadRobotSpawns()
{
    g_SqRobotSpawnCount = CollectRenownEscortTeamSpawns(RenownRobotTeam(), g_SqRobotSpawns);
}

// How far the nearest robot spawn is; -1 when the map has none.
float SqDistanceFromRobotSpawn(const float origin[3])
{
    return GetRenownEscortNearestSpawn(origin, g_SqRobotSpawns, g_SqRobotSpawnCount);
}

// ---- Markers ------------------------------------------------------------------

// Sends the robots to origin, while robots walk; else takes the marker away.
void SqHoldRobotMarker(int slot, const float origin[3])
{
    if (!IsRenownRobotMarkerWanted())
    {
        SqReleaseRobotMarker(slot);
        return;
    }
    int flag = EntRefToEntIndex(g_SqMarkerRefs[slot]);
    if (flag <= 0)
    {
        char name[32];
        FormatEx(name, sizeof(name), "renown_sidequest_marker_%d", slot);
        flag = CreateRenownRobotMarker(name);
        if (flag == -1)
        {
            return;
        }
        g_SqMarkerRefs[slot] = EntIndexToEntRef(flag);
    }
    float spot[3];
    spot[0] = origin[0];
    spot[1] = origin[1];
    spot[2] = origin[2] + 36.0;
    TeleportEntity(flag, spot, NULL_VECTOR, NULL_VECTOR);
    HoldRenownRobotMarkerDropped(flag);
}

void SqReleaseRobotMarker(int slot)
{
    int flag = EntRefToEntIndex(g_SqMarkerRefs[slot]);
    g_SqMarkerRefs[slot] = INVALID_ENT_REFERENCE;
    if (flag > 0)
    {
        RemoveRenownRobotMarker(flag);
    }
}

// One of the side quests' robot markers (IsRenownRobotMarker).
bool IsSideQuestRobotMarker(int entity)
{
    for (int slot = 0; slot < SQ_MAX_MARKERS; slot++)
    {
        if (entity > 0 && EntRefToEntIndex(g_SqMarkerRefs[slot]) == entity)
        {
            return true;
        }
    }
    return false;
}

// A standing Engineer or Courier of a side quest: robots arrive away from it
// and out of its sight (exp_spawns.inc).
bool IsSideQuestGuarded(int client)
{
    return SqGuardSlot(client) != -1 && IsClientInGame(client) && IsPlayerAlive(client);
}

// A floating label with the distance, seen through walls, that moves with
// entity; every player sees it (id + their index).
void SqShowFollowMarker(int id, int entity, const char[] text, float lifetime)
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownAnnotationViewer(client))
        {
            ShowRenownEntityAnnotation(client, id + client, entity, text, lifetime);
        }
    }
}

void SqShowSpotMarker(int id, const float origin[3], const char[] text, float lifetime)
{
    ShowRenownWorldAnnotationToAll(id, origin, text, lifetime);
}

void SqHideMarker(int id)
{
    HideRenownWorldAnnotationFromAll(id);
}

// ---- The clock of the Civilian and the Fort (Renown's objective clock) --------

void SqStartClock(int seconds)
{
    StartRenownObjectiveClock(seconds);
}

void SqStopClock()
{
    StopRenownObjectiveClock();
}

int SqClockLeft()
{
    return GetRenownObjectiveSecondsLeft();
}

// Plays the minute and ten second warnings; true once the time is up.
bool SqTickClock(const char[] name)
{
    return TickRenownObjectiveClock(name);
}

// ---- Renown's own Courier escort and extraction ----------------------------------

// The Courier escort could start now: the Expedition wants one, the map has
// a nav mesh and none walks.
bool SqEscortStartable()
{
    return IsRenownEscortWanted() && IsRenownEscortNavReady() && !g_EscortActive;
}

bool SqEscortRunning()
{
    return g_EscortActive;
}

// Starts the Courier; its regular cadence counts again from here. Returns
// the Courier's user id, 0 when none started.
int SqStartEscort()
{
    if (!StartRenownEscort() || !g_EscortActive)
    {
        return 0;
    }
    g_EscortWavesSince = 0;
    int courier = GetRenownEscortCourier();
    // It takes the regular escort's place, so the self-test's merc walks with
    // it all the same (#337).
    RenownTrace("escort_start", "wave=%d courier=%d", g_Wave, courier);
    return courier > 0 ? GetClientUserId(courier) : 0;
}

// The Courier's max health, for this squad.
int SqEscortHealth()
{
    return g_EscortMaxHealth;
}

void SqStopEscort()
{
    StopRenownEscort(true);
}

// Renown's own extraction is open: no side quest starts.
bool SqExtractionOpen()
{
    return IsRenownExtractionOpen();
}
