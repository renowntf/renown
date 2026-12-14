#if defined _RENOWN_RADAR_OBJECTIVE_INCLUDED
    #endinput
#endif
#define _RENOWN_RADAR_OBJECTIVE_INCLUDED

// The live radar's objective on an Attack on Teufort map (game-data
// live-radar-objective.ts): what the robots go for instead of a bomb hatch.
// Included from radar.inc.
//
//   - Payload: the cart (where it is, how far along its track in thousandths,
//     how many push it), the track drawn faintly and the checkpoints.
//   - King of the Hill: the hill. Control points: the points. Each point says
//     who owns it.
//   - Capture the flag: the intel, through the bomb parts (radar_mvm.inc).
//
// The track and the point spots do not move: they go once per watcher and
// map. The cart goes in each report and counts as changed only after a few
// steps, a hundredth of the track or a new number of pushers; the points
// only when an owner changes. Read from entity properties only, like the rest
// of the radar. The goals of Renown's own modes are in radar_goals.inc.

#define RENOWN_RADAR_OBJECTIVE_NONE 0
#define RENOWN_RADAR_OBJECTIVE_INTEL 1
#define RENOWN_RADAR_OBJECTIVE_KOTH 2
#define RENOWN_RADAR_OBJECTIVE_PAYLOAD 3
#define RENOWN_RADAR_OBJECTIVE_POINTS 4
// The most track nodes walked, and how many spots the API takes.
#define RENOWN_RADAR_TRACK_WALK 256
#define RENOWN_RADAR_TRACK_SPOTS 64
// The most control points the API takes (MAX_CONTROL_POINTS in the SDK).
#define RENOWN_RADAR_MAX_POINTS 8
// A progress counts as changed after this many thousandths.
#define RENOWN_RADAR_PROGRESS_STEP 10
#define RENOWN_RADAR_NAME_LENGTH 128
// The goals of Renown's own modes (radar_goals.inc), as the API names them.
#define RENOWN_RADAR_MAX_GOALS 4
#define RENOWN_RADAR_GOAL_CIVILIAN 0
#define RENOWN_RADAR_GOAL_COURIER 1
#define RENOWN_RADAR_GOAL_DROP 2
#define RENOWN_RADAR_GOAL_EXTRACT 3
#define RENOWN_RADAR_GOAL_RAID 4

// -1: not looked at since the last forget.
int g_RadarObjective = -1;
// -1 not sent, 0 no cart, 1 a cart.
int g_RadarSentCart = -1;
float g_RadarSentCartX;
float g_RadarSentCartY;
int g_RadarSentCartProgress;
int g_RadarSentCartPushers;
// The watcher whose track went last, or 0 for none.
int g_RadarSentTrackWatcher;
int g_RadarSentPointCount = -1;
int g_RadarSentPointOwner[RENOWN_RADAR_MAX_POINTS];

void ForgetRenownRadarObjectiveSent()
{
    g_RadarObjective = -1;
    g_RadarSentCart = -1;
    g_RadarSentTrackWatcher = 0;
    g_RadarSentPointCount = -1;
    ForgetRenownRadarGoalsSent();
}

// ---------------------------------------------------------------- rules
// Pure, so the test build checks them (radar_tests.inc).

// The objective's word in the API, or false for none (the bomb of Mann vs.
// Machine, which the site draws by default).
bool GetRenownRadarObjectiveName(int objective, char[] name, int maxlen)
{
    switch (objective)
    {
        case RENOWN_RADAR_OBJECTIVE_INTEL: strcopy(name, maxlen, "intel");
        case RENOWN_RADAR_OBJECTIVE_KOTH: strcopy(name, maxlen, "koth");
        case RENOWN_RADAR_OBJECTIVE_PAYLOAD: strcopy(name, maxlen, "payload");
        case RENOWN_RADAR_OBJECTIVE_POINTS: strcopy(name, maxlen, "points");
        default:
        {
            name[0] = '\0';
            return false;
        }
    }
    return true;
}

// A point owner's word in the API: "red", "blu" or "none".
void GetRenownRadarOwnerName(int team, char[] name, int maxlen)
{
    if (!GetRenownRadarTeamName(team, name, maxlen))
    {
        strcopy(name, maxlen, "none");
    }
}

// Which of `count` track nodes is spot `pick` of `picks`: every node when
// they fit, else evenly apart, the first and the last always in.
int RenownRadarTrackIndex(int pick, int picks, int count)
{
    if (count <= picks || picks < 2)
    {
        return pick;
    }
    return pick * (count - 1) / (picks - 1);
}

// A fraction from 0 to 1 as thousandths.
int RenownRadarFractionPermille(float fraction)
{
    int permille = RoundToFloor(fraction * 1000.0);
    return permille < 0 ? 0 : (permille > 1000 ? 1000 : permille);
}

// Whether a progress changed enough for a report: a hundredth, or to or from
// the start or the end.
bool HasRenownRadarProgressChanged(int sent, int progress)
{
    int step = progress - sent;
    if (step < 0)
    {
        step = -step;
    }
    return step >= RENOWN_RADAR_PROGRESS_STEP || (progress == 0) != (sent == 0) || (progress == 1000) != (sent == 1000);
}

// ---------------------------------------------------------------- reading

int FindRenownRadarByName(const char[] classname, const char[] target)
{
    if (target[0] == '\0')
    {
        return -1;
    }
    char name[RENOWN_RADAR_NAME_LENGTH];
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        GetEntPropString(entity, Prop_Data, "m_iName", name, sizeof(name));
        if (StrEqual(name, target, false))
        {
            return entity;
        }
    }
    return -1;
}

// The enabled payload watcher of the stage being played, BLU's first, or -1
// (AOT robot_goal.inc reads the same).
int FindRenownRadarWatcher()
{
    int watcher = -1;
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "team_train_watcher")) != -1)
    {
        if (IsRenownRadarDisabled(entity, Prop_Data))
        {
            continue;
        }
        if (watcher == -1 || GetEntProp(entity, Prop_Send, "m_iTeamNum") == view_as<int>(TFTeam_Blue))
        {
            watcher = entity;
        }
    }
    return watcher;
}

// A flag of the map's own, not AOT's robot marker or a Renown pickup.
bool IsRenownRadarMapFlag(int flag)
{
    char name[64];
    GetEntPropString(flag, Prop_Data, "m_iName", name, sizeof(name));
    return StrContains(name, "renown_", false) != 0 && StrContains(name, "aot_", false) != 0;
}

int DetectRenownRadarObjective()
{
    if (FindRenownRadarWatcher() != -1)
    {
        return RENOWN_RADAR_OBJECTIVE_PAYLOAD;
    }
    if (GameRules_GetProp("m_bPlayingKoth") != 0)
    {
        return RENOWN_RADAR_OBJECTIVE_KOTH;
    }
    int flag = -1;
    while ((flag = FindEntityByClassname(flag, "item_teamflag")) != -1)
    {
        if (IsRenownRadarMapFlag(flag))
        {
            return RENOWN_RADAR_OBJECTIVE_INTEL;
        }
    }
    return FindEntityByClassname(-1, "team_control_point") != -1 ? RENOWN_RADAR_OBJECTIVE_POINTS : RENOWN_RADAR_OBJECTIVE_NONE;
}

// The objective of this map: none outside Attack on Teufort.
int GetRenownRadarObjective()
{
    if (IsMvMMap() || !g_RenownAotRuntime)
    {
        return RENOWN_RADAR_OBJECTIVE_NONE;
    }
    if (g_RadarObjective == -1)
    {
        g_RadarObjective = DetectRenownRadarObjective();
    }
    return g_RadarObjective;
}

// Whether the bomb parts (radar_mvm.inc) belong on the radar: the bomb of
// Mann vs. Machine, or the intel. A cart or a point has no hatch.
bool UsesRenownRadarBomb()
{
    int objective = GetRenownRadarObjective();
    return objective == RENOWN_RADAR_OBJECTIVE_NONE || objective == RENOWN_RADAR_OBJECTIVE_INTEL;
}

// The flag the robots go for: BLU's bomb, or RED's intel, which BLU takes.
int GetRenownRadarBombTeam()
{
    return GetRenownRadarObjective() == RENOWN_RADAR_OBJECTIVE_INTEL ? view_as<int>(TFTeam_Red) : view_as<int>(TFTeam_Blue);
}

// The cart of a watcher, or -1.
int FindRenownRadarCart(int watcher)
{
    char train[RENOWN_RADAR_NAME_LENGTH];
    GetEntPropString(watcher, Prop_Data, "m_iszTrain", train, sizeof(train));
    return FindRenownRadarByName("func_tracktrain", train);
}

// The cart: where it is, its progress in thousandths and its pushers (-1:
// the game does not say). False when there is none.
bool ReadRenownRadarCart(float &x, float &y, int &progress, int &pushers)
{
    int watcher = FindRenownRadarWatcher();
    int cart = watcher != -1 ? FindRenownRadarCart(watcher) : -1;
    if (cart == -1)
    {
        return false;
    }
    float origin[3];
    GetRenownRadarEntityOrigin(cart, origin);
    x = origin[0];
    y = origin[1];
    progress = HasEntProp(watcher, Prop_Send, "m_flTotalProgress") ? RenownRadarFractionPermille(GetEntPropFloat(watcher, Prop_Send, "m_flTotalProgress")) : 0;
    pushers = HasEntProp(watcher, Prop_Send, "m_nNumCappers") ? GetEntProp(watcher, Prop_Send, "m_nNumCappers") : -1;
    return true;
}

int FindRenownRadarTrackStart(int watcher)
{
    char name[RENOWN_RADAR_NAME_LENGTH];
    GetEntPropString(watcher, Prop_Data, "m_iszStartNode", name, sizeof(name));
    int start = FindRenownRadarByName("path_track", name);
    int cart = start == -1 ? FindRenownRadarCart(watcher) : -1;
    if (cart != -1)
    {
        // The cart's own first node.
        GetEntPropString(cart, Prop_Data, "m_target", name, sizeof(name));
        start = FindRenownRadarByName("path_track", name);
    }
    return start;
}

// The track from its start node to its goal node along the way the map is
// switched now, thinned to what the API takes. Returns how many spots.
int ReadRenownRadarTrack(int watcher, float[] xs, float[] ys)
{
    int node = FindRenownRadarTrackStart(watcher);
    char name[RENOWN_RADAR_NAME_LENGTH];
    GetEntPropString(watcher, Prop_Data, "m_iszGoalNode", name, sizeof(name));
    int goal = FindRenownRadarByName("path_track", name);
    float nodeXs[RENOWN_RADAR_TRACK_WALK], nodeYs[RENOWN_RADAR_TRACK_WALK];
    int count = 0;
    int start = node;
    while (node > MaxClients && count < RENOWN_RADAR_TRACK_WALK)
    {
        float origin[3];
        GetRenownRadarEntityOrigin(node, origin);
        nodeXs[count] = origin[0];
        nodeYs[count] = origin[1];
        count++;
        if (node == goal)
        {
            break;
        }
        node = GetEntPropEnt(node, Prop_Data, "m_pnext");
        if (node == start)
        {
            // A loop: once round is the whole track.
            break;
        }
    }
    int spots = count < RENOWN_RADAR_TRACK_SPOTS ? count : RENOWN_RADAR_TRACK_SPOTS;
    for (int pick = 0; pick < spots; pick++)
    {
        int index = RenownRadarTrackIndex(pick, spots, count);
        xs[pick] = nodeXs[index];
        ys[pick] = nodeYs[index];
    }
    return spots;
}

// The control points the HUD shows, each with its owner. Returns how many.
int ReadRenownRadarPoints(int[] indexes, int[] owners, float[] xs, float[] ys)
{
    int resource = FindEntityByClassname(-1, "tf_objective_resource");
    if (resource == -1 || !HasEntProp(resource, Prop_Send, "m_iNumControlPoints") || !HasEntProp(resource, Prop_Send, "m_iOwner") || !HasEntProp(resource, Prop_Send, "m_vCPPositions"))
    {
        return 0;
    }
    bool visibility = HasEntProp(resource, Prop_Send, "m_bCPIsVisible");
    int total = GetEntProp(resource, Prop_Send, "m_iNumControlPoints");
    int count = 0;
    for (int index = 0; index < total && index < RENOWN_RADAR_MAX_POINTS; index++)
    {
        if (visibility && GetEntProp(resource, Prop_Send, "m_bCPIsVisible", _, index) == 0)
        {
            continue;
        }
        float spot[3];
        GetEntPropVector(resource, Prop_Send, "m_vCPPositions", spot, index);
        indexes[count] = index;
        owners[count] = GetEntProp(resource, Prop_Send, "m_iOwner", _, index);
        xs[count] = spot[0];
        ys[count] = spot[1];
        count++;
    }
    return count;
}

bool HaveRenownRadarPointsChanged(int count, const int[] owners)
{
    if (count != g_RadarSentPointCount)
    {
        return true;
    }
    for (int index = 0; index < count; index++)
    {
        if (owners[index] != g_RadarSentPointOwner[index])
        {
            return true;
        }
    }
    return false;
}

bool HasRenownRadarObjectiveChanged()
{
    if (HaveRenownRadarGoalsChanged())
    {
        return true;
    }
    int objective = GetRenownRadarObjective();
    if (objective == RENOWN_RADAR_OBJECTIVE_NONE)
    {
        return false;
    }
    if (objective == RENOWN_RADAR_OBJECTIVE_PAYLOAD)
    {
        float x, y;
        int progress, pushers;
        bool cart = ReadRenownRadarCart(x, y, progress, pushers);
        if (g_RadarSentCart != (cart ? 1 : 0))
        {
            return true;
        }
        if (cart && (pushers != g_RadarSentCartPushers || HasRenownRadarProgressChanged(g_RadarSentCartProgress, progress) || HasRenownRadarMoved(g_RadarSentCartX, g_RadarSentCartY, x, y)))
        {
            return true;
        }
        int watcher = FindRenownRadarWatcher();
        if (watcher != -1 && EntIndexToEntRef(watcher) != g_RadarSentTrackWatcher)
        {
            return true;
        }
    }
    int indexes[RENOWN_RADAR_MAX_POINTS], owners[RENOWN_RADAR_MAX_POINTS];
    float xs[RENOWN_RADAR_MAX_POINTS], ys[RENOWN_RADAR_MAX_POINTS];
    return HaveRenownRadarPointsChanged(ReadRenownRadarPoints(indexes, owners, xs, ys), owners);
}

// ---------------------------------------------------------------- sending

#if defined _ripext_included_
JSONObject NewRenownRadarSpot(float x, float y)
{
    JSONObject spot = new JSONObject();
    spot.SetInt("x", RoundToNearest(x));
    spot.SetInt("y", RoundToNearest(y));
    return spot;
}

void AddRenownRadarCart(JSONObject payload)
{
    float x, y;
    int progress, pushers;
    if (!ReadRenownRadarCart(x, y, progress, pushers))
    {
        payload.SetNull("cart");
        g_RadarSentCart = 0;
        return;
    }
    JSONObject cart = NewRenownRadarSpot(x, y);
    cart.SetInt("progress", progress);
    if (pushers >= 0)
    {
        cart.SetInt("pushers", pushers > 100 ? 100 : pushers);
    }
    payload.Set("cart", cart);
    delete cart;
    g_RadarSentCart = 1;
    g_RadarSentCartX = x;
    g_RadarSentCartY = y;
    g_RadarSentCartProgress = progress;
    g_RadarSentCartPushers = pushers;

    int watcher = FindRenownRadarWatcher();
    int ref = EntIndexToEntRef(watcher);
    if (ref == g_RadarSentTrackWatcher)
    {
        return;
    }
    g_RadarSentTrackWatcher = ref;
    float xs[RENOWN_RADAR_TRACK_SPOTS], ys[RENOWN_RADAR_TRACK_SPOTS];
    int spots = ReadRenownRadarTrack(watcher, xs, ys);
    if (spots < 2)
    {
        return;
    }
    JSONArray track = new JSONArray();
    for (int index = 0; index < spots; index++)
    {
        JSONObject spot = NewRenownRadarSpot(xs[index], ys[index]);
        track.Push(spot);
        delete spot;
    }
    payload.Set("track", track);
    delete track;
}

void AddRenownRadarPoints(JSONObject payload)
{
    int indexes[RENOWN_RADAR_MAX_POINTS], owners[RENOWN_RADAR_MAX_POINTS];
    float xs[RENOWN_RADAR_MAX_POINTS], ys[RENOWN_RADAR_MAX_POINTS];
    int count = ReadRenownRadarPoints(indexes, owners, xs, ys);
    if (!HaveRenownRadarPointsChanged(count, owners))
    {
        // The API keeps the last ones.
        return;
    }
    JSONArray points = new JSONArray();
    char owner[8];
    for (int index = 0; index < count; index++)
    {
        JSONObject point = NewRenownRadarSpot(xs[index], ys[index]);
        point.SetInt("index", indexes[index]);
        GetRenownRadarOwnerName(owners[index], owner, sizeof(owner));
        point.SetString("owner", owner);
        points.Push(point);
        delete point;
        g_RadarSentPointOwner[index] = owners[index];
    }
    g_RadarSentPointCount = count;
    if (count > 0)
    {
        payload.Set("points", points);
    }
    delete points;
}

// The objective and the goals, into a report.
void AddRenownRadarObjective(JSONObject payload)
{
    AddRenownRadarGoals(payload);
    char name[16];
    int objective = GetRenownRadarObjective();
    if (!GetRenownRadarObjectiveName(objective, name, sizeof(name)))
    {
        return;
    }
    payload.SetString("objective", name);
    if (objective == RENOWN_RADAR_OBJECTIVE_PAYLOAD)
    {
        AddRenownRadarCart(payload);
    }
    AddRenownRadarPoints(payload);
}
#endif
