#if defined _RENOWN_SQ_GUARD_INCLUDED
    #endinput
#endif
#define _RENOWN_SQ_GUARD_INCLUDED

// A fair chance for the friends of the Protect and Escort side quests, as the
// Escort playlist's Civilian got in renowntf/renown#285. Before it, nearly
// every Protect was lost: the Engineers stood alone, with the robots sent to
// them at once, and a group of robots took their health in about a second.
//
//   shield   ubered until a merc comes within renown_sidequest_guard_radius,
//            then renown_sidequest_guard_head_start seconds more. With no
//            merc in renown_sidequest_guard_wait seconds it ends all the
//            same, so an Engineer nobody defends still dies.
//   limit    after that, one loses at most renown_sidequest_guard_damage
//            percent of its max health a second, however many robots shoot.
//   robots   they are sent to an Engineer only once its shield is over
//            (engineers.inc), and arrive away from it (IsSideQuestGuarded).
//   spots    a short walk from the mercs and close enough to each other for
//            one squad to hold both.
//
// The Civilian mode does not use it.

// One slot per Engineer, then the Courier.
#define SQ_GUARD_COURIER SQ_MAX_ENGINEERS
#define SQ_GUARD_SLOTS (SQ_MAX_ENGINEERS + 1)
#define SQ_GUARD_SPOT_SAMPLES 16

int g_SqGuardUserIds[SQ_GUARD_SLOTS];
int g_SqGuardMost[SQ_GUARD_SLOTS];
bool g_SqGuardShield[SQ_GUARD_SLOTS];
float g_SqGuardStartedAt[SQ_GUARD_SLOTS];
// When a merc first came near, 0 before that.
float g_SqGuardMetAt[SQ_GUARD_SLOTS];
float g_SqGuardOpenAt[SQ_GUARD_SLOTS];
// What it lost lately, draining at its limit a second, and when that was
// last worked out.
float g_SqGuardRecent[SQ_GUARD_SLOTS];
float g_SqGuardRecentAt[SQ_GUARD_SLOTS];

ConVar g_SqCvarGuardRadius;
ConVar g_SqCvarGuardWait;
ConVar g_SqCvarGuardHeadStart;
ConVar g_SqCvarGuardDamage;
ConVar g_SqCvarProtectWalk;
ConVar g_SqCvarProtectApart;

void CreateSqGuardConVars()
{
    g_SqCvarGuardRadius = CreateConVar("renown_sidequest_guard_radius", "500", "Side quests: how near a merc must come to a protected Engineer or the Courier to count as there", FCVAR_NOTIFY, true, 64.0, true, 5000.0);
    g_SqCvarGuardWait = CreateConVar("renown_sidequest_guard_wait", "30", "Side quests: most seconds a protected Engineer or the Courier stays ubered with no merc near", FCVAR_NOTIFY, true, 0.0, true, 600.0);
    g_SqCvarGuardHeadStart = CreateConVar("renown_sidequest_guard_head_start", "8", "Side quests: seconds the Uber lasts after the first merc is near", FCVAR_NOTIFY, true, 0.0, true, 120.0);
    g_SqCvarGuardDamage = CreateConVar("renown_sidequest_guard_damage", "8", "Side quests: most of its max health, in percent, a protected Engineer or the Courier loses a second", FCVAR_NOTIFY, true, 1.0, true, 100.0);
    g_SqCvarProtectWalk = CreateConVar("renown_sidequest_protect_walk", "900", "Side quests: how far from the nearest merc the protected Engineers should stand", FCVAR_NOTIFY, true, 0.0, true, 10000.0);
    g_SqCvarProtectApart = CreateConVar("renown_sidequest_protect_apart", "600", "Side quests: how far from each other the protected Engineers should stand", FCVAR_NOTIFY, true, 100.0, true, 10000.0);
}

void SqGuardMapStart()
{
    for (int slot = 0; slot < SQ_GUARD_SLOTS; slot++)
    {
        SqGuardClear(slot);
    }
}

void SqGuardClear(int slot)
{
    g_SqGuardUserIds[slot] = 0;
    g_SqGuardMost[slot] = 0;
    g_SqGuardShield[slot] = false;
    g_SqGuardStartedAt[slot] = 0.0;
    g_SqGuardMetAt[slot] = 0.0;
    g_SqGuardOpenAt[slot] = 0.0;
    g_SqGuardRecent[slot] = 0.0;
    g_SqGuardRecentAt[slot] = 0.0;
}

// ---- Rules, no game state (sidequest_guard_tests.inc) --------------------------

// The shield holds: sinceMet seconds after the first merc came near (below 0:
// none has), waited seconds after it went up.
bool SqGuardShieldHolds(float waited, float sinceMet, float wait, float headStart)
{
    return sinceMet >= 0.0 ? sinceMet < headStart : waited < wait;
}

// How much of a hit counts, in whole points. recent is what was lost lately:
// it drains at limit a second, and a hit fills it to one second's worth.
float SqGuardHit(float damage, float &recent, float elapsed, float limit)
{
    recent -= elapsed * limit;
    if (recent < 0.0)
    {
        recent = 0.0;
    }
    float room = recent < limit ? float(RoundToFloor(limit - recent)) : 0.0;
    float taken = damage > room ? room : damage;
    recent += taken;
    return taken;
}

// How far a spot is from the one wanted: walk units from the nearest merc and
// apart from the nearest other Engineer. The lowest is best; a distance below
// 0 means there is none to measure from.
float SqGuardSpotScore(float fromMerc, float fromOthers, float walk, float apart)
{
    float score = fromMerc < 0.0 ? 0.0 : FloatAbs(fromMerc - walk);
    return fromOthers < 0.0 ? score : score + FloatAbs(fromOthers - apart);
}

// ---- The guard ------------------------------------------------------------------

void SqGuardStart(int slot, int client, int most)
{
    SqGuardStop(slot);
    g_SqGuardUserIds[slot] = GetClientUserId(client);
    g_SqGuardMost[slot] = most;
    g_SqGuardShield[slot] = true;
    g_SqGuardStartedAt[slot] = GetGameTime();
    SDKHook(client, SDKHook_OnTakeDamageAlive, OnSqGuardTakeDamage);
}

void SqGuardStop(int slot)
{
    int client = SqGuardClient(slot);
    if (client > 0 && IsClientInGame(client))
    {
        SDKUnhook(client, SDKHook_OnTakeDamageAlive, OnSqGuardTakeDamage);
        if (g_SqGuardShield[slot])
        {
            TF2_RemoveCondition(client, TFCond_UberchargedCanteen);
        }
    }
    SqGuardClear(slot);
}

int SqGuardClient(int slot)
{
    int userId = g_SqGuardUserIds[slot];
    return userId != 0 ? GetClientOfUserId(userId) : 0;
}

// The slot client is guarded in, -1 for none.
int SqGuardSlot(int client)
{
    for (int slot = 0; slot < SQ_GUARD_SLOTS; slot++)
    {
        if (g_SqGuardUserIds[slot] != 0 && SqGuardClient(slot) == client)
        {
            return slot;
        }
    }
    return -1;
}

// Still ubered: the robots are not sent to it yet.
bool SqGuardShielded(int slot)
{
    return g_SqGuardShield[slot];
}

// Every tick while one stands: keeps the shield up, or ends it.
void TickSqGuard(int slot, const char[] name)
{
    int client = SqGuardClient(slot);
    if (!g_SqGuardShield[slot] || client <= 0 || !IsClientInGame(client) || !IsPlayerAlive(client))
    {
        return;
    }
    float now = GetGameTime();
    if (g_SqGuardMetAt[slot] <= 0.0 && SqGuardMercNear(client))
    {
        g_SqGuardMetAt[slot] = now;
        SqLog("side quest guard", "a merc reached %s, its Uber ends in %.0f s, then it loses at most %.0f HP a second", name, g_SqCvarGuardHeadStart.FloatValue, SqGuardLimit(slot));
    }
    float sinceMet = g_SqGuardMetAt[slot] > 0.0 ? now - g_SqGuardMetAt[slot] : -1.0;
    if (SqGuardShieldHolds(now - g_SqGuardStartedAt[slot], sinceMet, g_SqCvarGuardWait.FloatValue, g_SqCvarGuardHeadStart.FloatValue))
    {
        // A few ticks long and refreshed, so it runs out on its own when the
        // plugin goes away.
        TF2_AddCondition(client, TFCond_UberchargedCanteen, SQ_TICK * 4.0);
        return;
    }
    g_SqGuardShield[slot] = false;
    g_SqGuardOpenAt[slot] = now;
    TF2_RemoveCondition(client, TFCond_UberchargedCanteen);
    if (sinceMet < 0.0)
    {
        SqLog("side quest guard", "no merc reached %s, its Uber is over", name);
    }
}

bool SqGuardMercNear(int client)
{
    float origin[3];
    GetClientAbsOrigin(client, origin);
    float distance = SqNearestMercDistance(origin);
    return distance >= 0.0 && distance <= g_SqCvarGuardRadius.FloatValue;
}

// How far the nearest living merc is; -1 when none lives.
float SqNearestMercDistance(const float origin[3])
{
    float nearest = -1.0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!SqIsLivingMerc(client))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        float distance = GetVectorDistance(position, origin);
        if (nearest < 0.0 || distance < nearest)
        {
            nearest = distance;
        }
    }
    return nearest;
}

// The health one may lose a second.
float SqGuardLimit(int slot)
{
    return float(g_SqGuardMost[slot]) * g_SqCvarGuardDamage.FloatValue / 100.0;
}

// SDKHook_OnTakeDamageAlive: the damage TF2 is about to take off its health,
// crits, falloff and the robots' charge included. TF2 leaves the population's
// damage multiplier off a bot, so nothing is added after this.
public Action OnSqGuardTakeDamage(int victim, int &attacker, int &inflictor, float &damage, int &damagetype)
{
    int slot = SqGuardSlot(victim);
    if (slot == -1 || damage <= 0.0)
    {
        return Plugin_Continue;
    }
    if (g_SqGuardShield[slot])
    {
        damage = 0.0;
        return Plugin_Handled;
    }
    float now = GetGameTime();
    float taken = SqGuardHit(damage, g_SqGuardRecent[slot], now - g_SqGuardRecentAt[slot], SqGuardLimit(slot));
    g_SqGuardRecentAt[slot] = now;
    if (taken >= damage)
    {
        return Plugin_Continue;
    }
    damage = taken;
    return taken > 0.0 ? Plugin_Changed : Plugin_Handled;
}

// One log line on how long one held, to tune the numbers above by.
void SqGuardLogDown(int slot, const char[] name)
{
    if (g_SqGuardUserIds[slot] == 0)
    {
        return;
    }
    if (g_SqGuardOpenAt[slot] <= 0.0)
    {
        SqLog("side quest guard", "%s went down with its Uber on", name);
        return;
    }
    SqLog("side quest guard", "%s went down %.0f s after its Uber, a merc %s", name, GetGameTime() - g_SqGuardOpenAt[slot], g_SqGuardMetAt[slot] > 0.0 ? "had reached it" : "never came");
}

void SqGuardLogStanding(int slot, const char[] name)
{
    int client = SqGuardClient(slot);
    if (client > 0 && IsClientInGame(client) && IsPlayerAlive(client))
    {
        SqLog("side quest guard", "%s made it with %d of %d HP", name, GetClientHealth(client), g_SqGuardMost[slot]);
    }
}

// ---- Where the protected Engineers stand -------------------------------------------

// Of a few open spots away from the robots' spawn, the one closest to a short
// walk from the mercs and the wanted distance from the Engineers already
// placed. Returns how many it found.
int SqPickGuardedSpots(int count, float spots[SQ_MAX_ENGINEERS][3])
{
    SqReadRobotSpawns();
    float walk = g_SqCvarProtectWalk.FloatValue;
    float apart = g_SqCvarProtectApart.FloatValue;
    for (int placed = 0; placed < count; placed++)
    {
        float best = -1.0;
        for (int sample = 0; sample < SQ_GUARD_SPOT_SAMPLES; sample++)
        {
            float spot[3];
            if (!SqFindSpot(spot))
            {
                continue;
            }
            float fromOthers = -1.0;
            for (int other = 0; other < placed; other++)
            {
                float distance = GetVectorDistance(spot, spots[other]);
                if (fromOthers < 0.0 || distance < fromOthers)
                {
                    fromOthers = distance;
                }
            }
            if (!SqSpotFits(SqDistanceFromRobotSpawn(spot), fromOthers, SQ_ENGINEER_FROM_ROBOTS, apart * 0.5))
            {
                continue;
            }
            float score = SqGuardSpotScore(SqNearestMercDistance(spot), fromOthers, walk, apart);
            if (best < 0.0 || score < best)
            {
                best = score;
                spots[placed][0] = spot[0];
                spots[placed][1] = spot[1];
                spots[placed][2] = spot[2];
            }
        }
        if (best < 0.0)
        {
            return placed;
        }
    }
    return count;
}
