#if defined _RENOWN_EXP_SPAWNS_SEARCH_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_SPAWNS_SEARCH_INCLUDED

// The search for a robot's random place (the rules are in exp_spawns.inc),
// done over several ticks. Every place that is looked at costs traces, more
// with every merc, and with 32 mercs one robot's search took up to 18 ms of
// the 15 ms a tick has (#1182). So robots wait in a line: one robot a tick,
// and at most RENOWN_EXP_SPAWN_CHECKS places a tick. A search takes 8 ticks
// (0.12 s) at the most; the robot stands at the map's own spawn meanwhile.
// Included from exp_spawns.inc.

#define RENOWN_EXP_SPAWN_CHECKS 32

// One look for a place, which can stop and go on.
enum struct RenownPlaceSearch
{
    float scale;
    float share;    // of renown_expedition_spawn_min
    int count;      // nav places when it began
    int step;
    int index;      // the next place of the walk
    int visit;      // places walked
    int checked;    // of those, places that got the full checks
    int sample;     // random places tried after the walk
    float best;     // the widest spread so far, when found
    bool found;
    float dest[3];
}

// Robots waiting for a place, by user ID, the first being searched for.
ArrayList g_ExpSpawnQueue;
bool g_ExpSpawnFrame;
bool g_ExpSearching;
RenownPlaceSearch g_ExpSearch;

void StartRenownPlaceSearch(RenownPlaceSearch search, float scale, float share)
{
    ArrayList places = GetRenownNavPlaces();
    search.scale = scale;
    search.share = share;
    search.count = places == null ? 0 : places.Length;
    search.step = search.count > 0 ? GetRenownPlaceStep(search.count) : 1;
    search.index = search.count > 0 ? GetRandomInt(0, search.count - 1) : 0;
    search.visit = 0;
    search.checked = 0;
    search.sample = 0;
    search.best = -1.0;
    search.found = false;
}

// One candidate: when it passes every rule, kept if it spreads out more than
// the best so far. True once one is spread far enough to stop looking.
bool TryRenownExpeditionPlace(RenownPlaceSearch search, const float place[4], int bot)
{
    float point[3], stand[3];
    point[0] = place[0];
    point[1] = place[1];
    point[2] = place[2];
    if (!IsRenownExpeditionSpawnOk(point, stand, bot, search.scale, search.share))
    {
        return false;
    }
    float spread = GetRenownSpawnSpread(stand);
    if (spread > search.best)
    {
        search.best = spread;
        search.dest = stand;
        search.found = true;
    }
    return spread >= RENOWN_EXP_SPAWN_SPREAD;
}

// Goes on with a search for at most `most` full checks. True when it is over;
// search.found says whether search.dest is a place.
//
// First the places in ambush range: every place is walked from a random
// start, and up to RENOWN_EXP_SPAWN_SAMPLES of those in range get the full
// checks. Only when none passes, random places anywhere, as far as they lie.
// Of those that pass, the first far from the recent places, else the best
// spread.
bool StepRenownPlaceSearch(RenownPlaceSearch search, int bot, int most)
{
    ArrayList places = GetRenownNavPlaces();
    if (places == null || places.Length == 0 || places.Length != search.count)
    {
        // None, or read again meanwhile: the robot stays where it is.
        search.found = false;
        return true;
    }
    float place[4];
    int done;
    ReadRenownSpawnMercs();
    while (search.visit < search.count && search.checked < RENOWN_EXP_SPAWN_SAMPLES)
    {
        if (done >= most)
        {
            return false;
        }
        float point[3];
        places.GetArray(search.index, place, 4);
        search.index = (search.index + search.step) % search.count;
        search.visit++;
        point[0] = place[0];
        point[1] = place[1];
        point[2] = place[2];
        if (place[3] < RENOWN_SPOT_HULL_WIDTH * search.scale || !IsRenownAmbushRange(GetRenownReadMercDistance(point), search.share))
        {
            continue;
        }
        search.checked++;
        done++;
        if (TryRenownExpeditionPlace(search, place, bot))
        {
            return true;
        }
    }
    if (search.found && search.sample == 0)
    {
        return true;
    }
    while (search.sample < RENOWN_EXP_SPAWN_SAMPLES)
    {
        if (done >= most)
        {
            return false;
        }
        search.sample++;
        places.GetArray(GetRandomInt(0, search.count - 1), place, 4);
        if (place[3] < RENOWN_SPOT_HULL_WIDTH * search.scale)
        {
            continue;
        }
        done++;
        if (TryRenownExpeditionPlace(search, place, bot))
        {
            return true;
        }
    }
    return true;
}

// A fresh place for a new group, found at once.
bool PickRenownExpeditionPlace(float dest[3], int bot, float scale, float share = 1.0)
{
    RenownPlaceSearch search;
    StartRenownPlaceSearch(search, scale, share);
    while (!StepRenownPlaceSearch(search, bot, RENOWN_EXP_SPAWN_CHECKS))
    {
    }
    if (search.found)
    {
        dest = search.dest;
    }
    return search.found;
}

// A step that visits every one of `count` places once: a prime that does
// not divide it, so neighbours in the nav file (often neighbours on the
// map) are not checked one after another.
int GetRenownPlaceStep(int count)
{
    int primes[4] = { 97, 89, 83, 79 };
    for (int index = 0; index < sizeof(primes); index++)
    {
        if (count % primes[index] != 0)
        {
            return primes[index] % count == 0 ? 1 : primes[index] % count;
        }
    }
    return 1;
}

// ---- The line of robots -----------------------------------------------------

void ResetRenownSpawnQueue()
{
    delete g_ExpSpawnQueue;
    g_ExpSearching = false;
}

// A robot the game just spawned: moved within the next ticks.
void QueueRenownExpeditionRobot(int bot)
{
    if (g_ExpSpawnQueue == null)
    {
        g_ExpSpawnQueue = new ArrayList();
    }
    g_ExpSpawnQueue.Push(GetClientUserId(bot));
    if (!g_ExpSpawnFrame)
    {
        g_ExpSpawnFrame = true;
        RequestFrame(Frame_RenownExpeditionSpawns);
    }
}

public void Frame_RenownExpeditionSpawns(any data)
{
    g_ExpSpawnFrame = false;
    if (g_ExpSpawnQueue == null || g_ExpSpawnQueue.Length == 0)
    {
        return;
    }
    int bot = GetClientOfUserId(g_ExpSpawnQueue.Get(0));
    bool over = true;
    if (IsThreatClient(bot) && IsPlayerAlive(bot) && g_RunActive && IsRenownRandomSpawnRun())
    {
        over = TickRenownExpeditionRobot(bot);
        if (over)
        {
            SpawnMvmTeleport(bot);
        }
    }
    if (over)
    {
        g_ExpSearching = false;
        g_ExpSpawnQueue.Erase(0);
    }
    if (g_ExpSpawnQueue.Length > 0)
    {
        g_ExpSpawnFrame = true;
        RequestFrame(Frame_RenownExpeditionSpawns);
    }
}

// One tick of the search for one robot. True when it was moved, or stays.
bool TickRenownExpeditionRobot(int bot)
{
    float scale = GetRenownSpawnScale(bot);
    if (!g_ExpSearching)
    {
        if (JoinRenownSpawnGroup(bot, scale))
        {
            return true;
        }
        StartRenownPlaceSearch(g_ExpSearch, scale, 1.0);
        g_ExpSearching = true;
    }
    if (!StepRenownPlaceSearch(g_ExpSearch, bot, RENOWN_EXP_SPAWN_CHECKS))
    {
        return false;
    }
    if (g_ExpSearch.found)
    {
        StartRenownSpawnGroup(bot, g_ExpSearch.dest);
        return true;
    }
    if (g_ExpSearch.share > RENOWN_EXP_SPAWN_NEAR_SHARE)
    {
        StartRenownPlaceSearch(g_ExpSearch, scale, RENOWN_EXP_SPAWN_NEAR_SHARE);
        return false;
    }
    KeepRenownExpeditionRobot(bot);
    return true;
}
