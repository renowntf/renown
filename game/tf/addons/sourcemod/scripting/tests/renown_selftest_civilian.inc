#if defined _RENOWN_SELFTEST_CIVILIAN_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_CIVILIAN_INCLUDED

// AOT self-test: the Escort playlist's Civilian (an entry with "+escort").
// The robots run free for CIVILIAN_WATCH seconds of the wave and the merc
// stays next to the Civilian, so it walks. Read off the game, not off Renown:
//   - the robots' marker sits on it while it stands;
//   - robots come to it from their spawn;
//   - it is bigger than a merc;
//   - its shots hurt robots.
// Included from renown_selftest_modes.inc.

// Long enough for wave 1's robots to cross mvm_decoy.
#define CIVILIAN_WATCH 75.0
// The marker is put on the Civilian once a second, and it walks 150 units in
// that time.
#define CIVILIAN_MARKER_NEAR 240.0
#define CIVILIAN_REACHED 900.0
#define CIVILIAN_MODEL "models/player/civilian/civilian.mdl"

bool g_CivilianUp;
bool g_CivilianSeen;
int g_CivilianLooks;
int g_CivilianMarkerOff;
int g_CivilianHits;
int g_CivilianDamage;
int g_CivilianKills;
float g_CivilianFirstGap;
float g_CivilianNearest;
float g_CivilianScale;
char g_CivilianModel[PLATFORM_MAX_PATH];
// The most TF2's boss bar showed while no Tank was up (#189).
int g_CivilianBar;
float g_CivilianFrom[3];
float g_CivilianWalked;

void InitCivilian()
{
    HookEvent("player_hurt", Event_CivilianHurtsRobot);
}

void OnCivilianMapStart()
{
    g_CivilianUp = false;
    g_CivilianSeen = false;
}

float WatchSeconds()
{
    float watch = g_CvarWatch.FloatValue;
    return StrEqual(g_EntryObjective, "escort") && watch < CIVILIAN_WATCH ? CIVILIAN_WATCH : watch;
}

// The merc follows it as it follows the Courier (TickModes).
void OnCivilianStart(const char[] detail)
{
    int civilian = ReadTraceInt(detail, "courier");
    g_CourierUserId = civilian >= 1 && civilian <= MaxClients && IsClientInGame(civilian) ? GetClientUserId(civilian) : 0;
    g_FollowCourier = true;
    g_CivilianUp = true;
    g_CivilianSeen = false;
    g_CivilianLooks = 0;
    g_CivilianMarkerOff = 0;
    g_CivilianHits = 0;
    g_CivilianDamage = 0;
    g_CivilianKills = 0;
    g_CivilianFirstGap = -1.0;
    g_CivilianNearest = -1.0;
    g_CivilianScale = 0.0;
    g_CivilianBar = 0;
    g_CivilianModel[0] = '\0';
    g_CivilianWalked = 0.0;
    Info("the Civilian set off: %s", detail);
}

// Every second of the wave.
void TickCivilian()
{
    int civilian = g_CivilianUp ? FindCourier() : 0;
    if (civilian == 0)
    {
        return;
    }
    float origin[3];
    GetClientAbsOrigin(civilian, origin);
    if (!g_CivilianSeen)
    {
        // Placed by now: the trace came before that.
        g_CivilianSeen = true;
        g_CivilianFrom = origin;
        return;
    }
    g_CivilianScale = GetEntPropFloat(civilian, Prop_Send, "m_flModelScale");
    GetClientModel(civilian, g_CivilianModel, sizeof(g_CivilianModel));
    int resource = FindEntityByClassname(-1, "monster_resource");
    if (resource != -1 && FindEntityByClassname(-1, "tank_boss") == -1)
    {
        int bar = GetEntProp(resource, Prop_Send, "m_iBossHealthPercentageByte");
        g_CivilianBar = bar > g_CivilianBar ? bar : g_CivilianBar;
    }
    float walked = GetVectorDistance(origin, g_CivilianFrom);
    if (walked > g_CivilianWalked)
    {
        g_CivilianWalked = walked;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsClientInGame(client) || !IsFakeClient(client) || GetClientTeam(client) != 3 || !IsPlayerAlive(client))
        {
            continue;
        }
        float pos[3];
        GetClientAbsOrigin(client, pos);
        float gap = GetVectorDistance(pos, origin);
        if (g_CivilianFirstGap < 0.0)
        {
            g_CivilianFirstGap = gap;
        }
        if (g_CivilianNearest < 0.0 || gap < g_CivilianNearest)
        {
            g_CivilianNearest = gap;
        }
    }
    // While it is down the marker belongs on a merc.
    if (TF2_IsPlayerInCondition(civilian, TFCond_Dazed))
    {
        return;
    }
    g_CivilianLooks++;
    float marker = CivilianMarkerGap(origin);
    if (marker < 0.0 || marker > CIVILIAN_MARKER_NEAR)
    {
        g_CivilianMarkerOff++;
    }
}

// How far Renown's marker is from the Civilian, -1 without one.
float CivilianMarkerGap(const float origin[3])
{
    int flag = -1;
    char target[64];
    while ((flag = FindEntityByClassname(flag, "item_teamflag")) != -1)
    {
        GetEntPropString(flag, Prop_Data, "m_iName", target, sizeof(target));
        if (StrEqual(target, "renown_expedition_pressure"))
        {
            float pos[3];
            GetEntPropVector(flag, Prop_Data, "m_vecAbsOrigin", pos);
            return GetVectorDistance(pos, origin);
        }
    }
    return -1.0;
}

public void Event_CivilianHurtsRobot(Event event, const char[] name, bool dontBroadcast)
{
    if (!g_Running || !g_CivilianUp || g_CourierUserId == 0 || event.GetInt("attacker") != g_CourierUserId)
    {
        return;
    }
    int victim = GetClientOfUserId(event.GetInt("userid"));
    if (victim <= 0 || GetClientTeam(victim) != 3)
    {
        return;
    }
    g_CivilianHits++;
    g_CivilianDamage += event.GetInt("damageamount");
    if (event.GetInt("health") <= 0)
    {
        g_CivilianKills++;
    }
}

// Once per wave, before the suite kills the robots.
void CivilianResult()
{
    if (!StrEqual(g_EntryObjective, "escort") || !HasRenownTrace())
    {
        return;
    }
    if (!g_CivilianUp || !g_CivilianSeen)
    {
        Result("FAIL", "civilian", "the wave ran %.0f s and no Civilian set off", StateSeconds());
        return;
    }
    // The marker may still be on its way in the looks around a knock-down.
    int slack = 2 + 2 * TraceCount(g_TraceWave, "vip_revived");
    Result(g_CivilianLooks >= 10 && g_CivilianMarkerOff <= slack ? "PASS" : "FAIL", "civilian-marker",
        "the robots' marker was off the Civilian in %d of %d looks", g_CivilianMarkerOff, g_CivilianLooks);
    Result(g_CivilianNearest >= 0.0 && g_CivilianNearest <= CIVILIAN_REACHED ? "PASS" : "FAIL", "civilian-robots",
        "the nearest robot came to %.0f units of the Civilian (the first was %.0f away)", g_CivilianNearest, g_CivilianFirstGap);
    Result(g_CivilianScale > 1.2 ? "PASS" : "FAIL", "civilian-size", "model scale %.2f", g_CivilianScale);
    // The model is not TF2's own: a server without its files keeps the class
    // model (renown/announcements.inc) and says so in its log.
    if (FileExists(CIVILIAN_MODEL, true))
    {
        Result(StrEqual(g_CivilianModel, CIVILIAN_MODEL) ? "PASS" : "FAIL", "civilian-model", "it wears %s", g_CivilianModel);
    }
    else
    {
        Result("WARN", "civilian-model", "this server has no %s, so it wears %s", CIVILIAN_MODEL, g_CivilianModel);
    }
    Result(g_CivilianBar > 0 ? "PASS" : "FAIL", "objective-bar", "TF2's boss bar showed its health at up to %d of 255", g_CivilianBar);
    Result(g_CivilianHits > 0 ? "PASS" : "FAIL", "civilian-fights",
        "its shotgun hit robots %d times for %d damage and destroyed %d", g_CivilianHits, g_CivilianDamage, g_CivilianKills);
    Result(g_CivilianWalked > 300.0 ? "PASS" : "FAIL", "civilian-walks", "it got %.0f units from where it set off", g_CivilianWalked);
}
