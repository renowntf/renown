// Tank checks for the AOT self-test (renown_aot_selftest.sp). Test servers
// only, never shipped.
//
// An entry "map=popfile" runs the map with the mission
// scripts/population/<popfile>.pop instead of the one the map list names
// (aot_popfile). The test missions live in tests/popfiles and are
// copied to the test server for the run:
//   pl_upward=renown_selftest_tank#1          a Tank and two Scouts: the
//                                             Tank must spawn on the
//                                             expected track, move, be
//                                             destroyed, and the wave end
//   pl_upward=renown_selftest_tank_deploy#1   a fast Tank nobody shoots: it
//                                             must reach the end of its
//                                             track and RED lose the wave
// A mission whose name has "tank" turns these checks on; one with
// "tank_deploy" lets the Tank through.

#define TANK_CHECK_START_AFTER 1.0
#define TANK_CHECK_MOVE_AFTER 15.0
#define TANK_CHECK_MOVE_MIN 300.0
#define TANK_CHECK_ROUTE_GAP 160.0

char g_EntryPopfile[96];
bool g_PopfileHooked;
bool g_TankEntry;
bool g_TankDeploy;

int g_TankRef = INVALID_ENT_REFERENCE;
float g_TankSpawnAt;
float g_TankSpawnPos[3];
float g_TankFarthest;
bool g_TankStartChecked;
bool g_TankMoveChecked;
bool g_TankDestroyed;
bool g_TankCounted;
int g_TankSkips;
char g_TankDeployHow[64];

void InitTankChecks()
{
    HookEvent("mvm_tank_destroyed_by_players", Event_TankDestroyed, EventHookMode_PostNoCopy);
}

// "map=popfile": the part after "=" is the mission.
void ParseTankEntry(char[] text)
{
    g_EntryPopfile[0] = '\0';
    int equals = FindCharInString(text, '=');
    if (equals != -1)
    {
        strcopy(g_EntryPopfile, sizeof(g_EntryPopfile), text[equals + 1]);
        text[equals] = '\0';
    }
    g_TankEntry = StrContains(g_EntryPopfile, "tank", false) != -1;
    g_TankDeploy = StrContains(g_EntryPopfile, "tank_deploy", false) != -1;
}

void AddTankEntryLabel()
{
    if (g_EntryPopfile[0] != '\0')
    {
        Format(g_Label, sizeof(g_Label), "%s=%s", g_Label, g_EntryPopfile);
    }
}

// Before the map change: aot.smx reads aot_popfile while the map loads.
void ApplyTankEntryPopfile()
{
    ConVar popfile = FindConVar("aot_popfile");
    if (popfile == null)
    {
        return;
    }
    if (!g_PopfileHooked)
    {
        g_PopfileHooked = true;
        popfile.AddChangeHook(OnAotPopfileChanged);
    }
    popfile.SetString(g_EntryPopfile[0] != '\0' ? g_EntryPopfile : "auto");
}

// The server's aot.cfg sets aot_popfile on every map start; the
// entry's mission wins while the suite runs.
public void OnAotPopfileChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    if (!g_Running)
    {
        return;
    }
    char wanted[96];
    strcopy(wanted, sizeof(wanted), g_EntryPopfile[0] != '\0' ? g_EntryPopfile : "auto");
    if (!StrEqual(newValue, wanted, false))
    {
        convar.SetString(wanted);
    }
}

void ResetTankWave()
{
    g_TankRef = INVALID_ENT_REFERENCE;
    g_TankSpawnAt = 0.0;
    g_TankFarthest = 0.0;
    g_TankStartChecked = false;
    g_TankMoveChecked = false;
    g_TankDestroyed = false;
    g_TankCounted = false;
    g_TankSkips = 0;
    g_TankDeployHow[0] = '\0';
}

void OnTankCreated(int entity)
{
    if (!g_TankEntry || g_TankRef != INVALID_ENT_REFERENCE)
    {
        return;
    }
    g_TankRef = EntIndexToEntRef(entity);
    g_TankSpawnAt = 0.0;
    SDKHook(entity, SDKHook_SpawnPost, OnTankSpawnPost);
}

public void OnTankSpawnPost(int entity)
{
    g_TankSpawnAt = GetEngineTime();
    GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", g_TankSpawnPos);
}

public void Event_TankDestroyed(Event event, const char[] name, bool dontBroadcast)
{
    if (g_Running && g_State == State_Wave)
    {
        g_TankDestroyed = true;
    }
}

void OnTankTrace(const char[] kind, const char[] detail)
{
    if (!g_TankEntry)
    {
        return;
    }
    if (StrEqual(kind, "robot") && StrContains(detail, "id=tank") != -1)
    {
        g_TankCounted = true;
    }
    else if (StrEqual(kind, "aot_tank_route"))
    {
        Info("AOT Tank route: %s", detail);
    }
    else if (StrEqual(kind, "aot_tank_skip"))
    {
        g_TankSkips++;
    }
    else if (StrEqual(kind, "aot_tank_deploy"))
    {
        strcopy(g_TankDeployHow, sizeof(g_TankDeployHow), detail);
    }
    else if (StrEqual(kind, "aot_tank_unstick") || StrEqual(kind, "aot_tank_cart"))
    {
        Info("AOT Tank: %s %s", kind, detail);
    }
}

int FindNamedEntity(const char[] classname, const char[] name)
{
    char target[128];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        GetEntPropString(entity, Prop_Data, "m_iName", target, sizeof(target));
        if (StrEqual(target, name))
        {
            return entity;
        }
    }
    return -1;
}

// AOT's chain: aot_tank_path_1, _2, ... Its first and last node.
int TankChainEnds(float first[3], float last[3])
{
    char name[64];
    int count;
    for (int index = 1; index <= 512; index++)
    {
        FormatEx(name, sizeof(name), "aot_tank_path_%d", index);
        int node = FindNamedEntity("path_track", name);
        if (node == -1)
        {
            break;
        }
        GetEntPropVector(node, Prop_Data, "m_vecAbsOrigin", index == 1 ? first : last);
        count = index;
    }
    if (count == 1)
    {
        last = first;
    }
    return count;
}

// How far a point is from AOT's chain, segment by segment (2D).
float TankDistanceFromChain(const float point[3])
{
    char name[64];
    float best = -1.0;
    float previous[3];
    for (int index = 1; index <= 512; index++)
    {
        FormatEx(name, sizeof(name), "aot_tank_path_%d", index);
        int node = FindNamedEntity("path_track", name);
        if (node == -1)
        {
            break;
        }
        float current[3];
        GetEntPropVector(node, Prop_Data, "m_vecAbsOrigin", current);
        if (index > 1)
        {
            float dx = current[0] - previous[0];
            float dy = current[1] - previous[1];
            float lengthSquared = dx * dx + dy * dy;
            float t = lengthSquared > 0.0 ? ((point[0] - previous[0]) * dx + (point[1] - previous[1]) * dy) / lengthSquared : 0.0;
            t = t < 0.0 ? 0.0 : (t > 1.0 ? 1.0 : t);
            float px = previous[0] + t * dx - point[0];
            float py = previous[1] + t * dy - point[1];
            float gap = SquareRoot(px * px + py * py);
            if (best < 0.0 || gap < best)
            {
                best = gap;
            }
        }
        previous = current;
    }
    return best;
}

float FlatDistance(const float a[3], const float b[3])
{
    return SquareRoot((a[0] - b[0]) * (a[0] - b[0]) + (a[1] - b[1]) * (a[1] - b[1]));
}

// Where the test expects the Tank's track to start and end, found apart
// from AOT: on a Payload map the enabled train watcher's start and goal
// nodes; elsewhere the robots' spawn and the merc's post (RED's intel or the
// control point nearest RED).
bool ExpectedTankTrack(float start[3], float goal[3], char[] what, int maxlen)
{
    int watcher = -1;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "team_train_watcher")) != -1)
    {
        if (!GetEntProp(entity, Prop_Data, "m_bDisabled") && (watcher == -1 || GetEntProp(entity, Prop_Send, "m_iTeamNum") == 3))
        {
            watcher = entity;
        }
    }
    if (watcher != -1)
    {
        char startName[128];
        char goalName[128];
        GetEntPropString(watcher, Prop_Data, "m_iszStartNode", startName, sizeof(startName));
        GetEntPropString(watcher, Prop_Data, "m_iszGoalNode", goalName, sizeof(goalName));
        int startNode = FindNamedEntity("path_track", startName);
        int goalNode = FindNamedEntity("path_track", goalName);
        if (startNode == -1 || goalNode == -1)
        {
            return false;
        }
        GetEntPropVector(startNode, Prop_Data, "m_vecAbsOrigin", start);
        GetEntPropVector(goalNode, Prop_Data, "m_vecAbsOrigin", goal);
        FormatEx(what, maxlen, "the cart's track %s to %s", startName, goalName);
        return true;
    }
    char name[64];
    bool found;
    entity = -1;
    while ((entity = FindEntityByClassname(entity, "info_player_teamspawn")) != -1)
    {
        GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
        if (GetEntProp(entity, Prop_Send, "m_iTeamNum") == 3 && StrEqual(name, "spawnbot"))
        {
            GetEntPropVector(entity, Prop_Data, "m_vecAbsOrigin", start);
            found = true;
            break;
        }
    }
    if (!found || !g_Post)
    {
        return false;
    }
    goal = g_PostPos;
    strcopy(what, maxlen, "the robots' spawn to the merc's post");
    return true;
}

void CheckTankStart(int tank)
{
    float first[3];
    float last[3];
    int nodes = TankChainEnds(first, last);
    float start[3];
    float goal[3];
    char what[160];
    if (!ExpectedTankTrack(start, goal, what, sizeof(what)))
    {
        Result("FAIL", "tank-track", "the test found no track to expect (no train watcher, robot spawn or merc post)");
        return;
    }
    float origin[3];
    GetEntPropVector(tank, Prop_Data, "m_vecAbsOrigin", origin);
    bool payload = FindEntityByClassname(-1, "team_train_watcher") != -1;
    float startGap = FlatDistance(g_TankSpawnPos, first);
    float endGap = FlatDistance(last, goal);
    // A Payload Tank starts on the cart's first node. Elsewhere it starts
    // where the route leaves the robots' spawn room, on their side of the map.
    bool startOk = nodes >= 2 && startGap <= 64.0 && (payload ? FlatDistance(first, start) <= 64.0 : FlatDistance(first, start) < FlatDistance(first, goal));
    bool endOk = payload ? endGap <= 64.0 : endGap <= 400.0;
    Result(startOk && endOk ? "PASS" : "FAIL", "tank-track", "expected %s: the Tank spawned at %.0f %.0f %.0f, %.0f units from the start of AOT's %d-node chain (chain start %.0f units from the expected start), chain end %.0f units from the expected end",
        what, g_TankSpawnPos[0], g_TankSpawnPos[1], g_TankSpawnPos[2], startGap, nodes, FlatDistance(first, start), endGap);
}

// Each second of a wave.
void TickTank()
{
    if (!g_TankEntry)
    {
        return;
    }
    int tank = EntRefToEntIndex(g_TankRef);
    if (tank <= 0 || !IsValidEntity(tank) || g_TankSpawnAt <= 0.0)
    {
        return;
    }
    float origin[3];
    GetEntPropVector(tank, Prop_Data, "m_vecAbsOrigin", origin);
    float moved = GetVectorDistance(origin, g_TankSpawnPos);
    if (moved > g_TankFarthest)
    {
        g_TankFarthest = moved;
    }
    float age = GetEngineTime() - g_TankSpawnAt;
    if (!g_TankStartChecked && age >= TANK_CHECK_START_AFTER)
    {
        g_TankStartChecked = true;
        CheckTankStart(tank);
    }
    if (!g_TankMoveChecked && age >= TANK_CHECK_MOVE_AFTER)
    {
        g_TankMoveChecked = true;
        float gap = TankDistanceFromChain(origin);
        bool ok = moved >= TANK_CHECK_MOVE_MIN && gap >= 0.0 && gap <= TANK_CHECK_ROUTE_GAP;
        Result(ok ? "PASS" : "FAIL", "tank-moves", "%.0f units from its spawn after %.0f s (at least %.0f wanted), %.0f units off AOT's chain, now at %.0f %.0f %.0f",
            moved, age, TANK_CHECK_MOVE_MIN, gap, origin[0], origin[1], origin[2]);
    }
}

// KillRobots leaves the Tank of a deploy entry alone.
bool TankSpared()
{
    return g_TankDeploy;
}

void TankWaveComplete()
{
    if (!g_TankEntry)
    {
        return;
    }
    if (g_TankDeploy)
    {
        Result("FAIL", "tank-deploy", "the wave was won; the Tank should have reached the end of its track (farthest %.0f units from its spawn)", g_TankFarthest);
        return;
    }
    if (g_TankRef == INVALID_ENT_REFERENCE)
    {
        Result("FAIL", "tank-spawned", "no Tank came this wave%s", g_TankSkips > 0 ? " (AOT skipped it: no route)" : "");
        return;
    }
    Result("PASS", "tank-spawned", "a Tank came this wave");
    if (!g_TankMoveChecked)
    {
        Result("FAIL", "tank-moves", "the Tank was gone before %.0f s (farthest %.0f units from its spawn)", TANK_CHECK_MOVE_AFTER, g_TankFarthest);
    }
    Result(g_TankDestroyed ? "PASS" : "FAIL", "tank-destroyed", "%s; the wave then ended", g_TankDestroyed ? "the merc destroyed the Tank (mvm_tank_destroyed_by_players)" : "the game never reported the Tank destroyed by players");
    if (HasRenownTrace())
    {
        Result(g_TankCounted ? "PASS" : "FAIL", "tank-renown", "%s", g_TankCounted ? "Renown counted the destroyed Tank for the merc (robot id=tank)" : "Renown did not count the destroyed Tank");
    }
}

// True when the lost wave was this entry's purpose.
bool TankWaveFailed()
{
    if (!g_TankDeploy)
    {
        return false;
    }
    g_WavesRun++;
    bool reached = g_TankDeployHow[0] != '\0';
    if (reached)
    {
        g_WavesPassed++;
    }
    Result(reached ? "PASS" : "FAIL", "tank-deploy", "RED lost the wave after %.0f s; the Tank got %.0f units from its spawn; AOT: %s",
        StateSeconds(), g_TankFarthest, reached ? g_TankDeployHow : "no Tank deploy seen");
    return true;
}
