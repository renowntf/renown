#if defined _RENOWN_EXP_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_RULES_INCLUDED

// Free-for-all Expeditions: the pure rules. Every number comes in as a
// parameter, so the unit tests (exp_tests.inc) check them without players.
// The state and the cvars that feed them are in exp_threat.inc and
// exp_session.inc.
//
// Threat is what players see instead of a shared wave count: it rises by one
// for each cleared wave, up to a ceiling set by the mercs present, falls to
// that ceiling at the next wave when mercs leave, and starts at 1 again when
// the server empties. Robot strength follows threat, never the round.

// Big Squad: robots get this much more health for each merc over six.
#define RENOWN_SQUAD_BASE_MERCS 6
#define RENOWN_SQUAD_HEALTH_PER_MERC 0.12
// TF2's own endless escalation per wave (tf_population_manager.cpp): bot
// upgrade cash and Tank health.
#define RENOWN_ENDLESS_BOT_CASH 120.0
#define RENOWN_ENDLESS_TANK_BOOST 0.2

// The highest threat this many mercs can reach.
int RenownThreatCeiling(int mercs, int base, int perMerc)
{
    int ceiling = base + perMerc * (mercs > 0 ? mercs : 0);
    return ceiling < 1 ? 1 : ceiling;
}

// A wave was cleared: one higher, never over the ceiling.
int RenownThreatAfterClear(int threat, int ceiling)
{
    int next = threat + 1;
    if (next > ceiling)
    {
        next = ceiling;
    }
    return next < 1 ? 1 : next;
}

// A wave starts: a threat over the ceiling (mercs left) falls to it.
int RenownThreatAtWaveStart(int threat, int ceiling)
{
    if (threat > ceiling)
    {
        threat = ceiling;
    }
    return threat < 1 ? 1 : threat;
}

// The mercs a server takes: the cvar, or fewer when the player slots could
// not also hold the robot base and two spare slots (a 32-slot server takes
// 22 mercs and keeps 8 slots for robots, never 1).
int RenownExpeditionMercCap(int mercCap, int base, int maxClients)
{
    int room = maxClients - base - 2;
    if (mercCap > room)
    {
        mercCap = room;
    }
    return mercCap < 1 ? 1 : mercCap;
}

// Robots at once: base + perMerc x mercs, plus one for every `threatEvery` threat
// levels past 1, capped by the cap and by the player slots left once every
// merc slot the server takes and two spare slots are kept.
int RenownRobotsAtOnce(int mercs, int threat, int base, int perMerc, int cap, int threatEvery, int maxClients, int mercCap)
{
    mercCap = RenownExpeditionMercCap(mercCap, base, maxClients);
    int robots = base + perMerc * (mercs > 0 ? mercs : 0);
    if (threatEvery > 0 && threat > 1)
    {
        robots += (threat - 1) / threatEvery;
    }
    if (robots > cap)
    {
        robots = cap;
    }
    int room = maxClients - mercCap - 2;
    if (robots > room)
    {
        robots = room;
    }
    return robots < 1 ? 1 : robots;
}

// Big Squad's robot health: +12% for each merc over six.
float RenownSquadHealthFactor(int mercs)
{
    int extra = mercs - RENOWN_SQUAD_BASE_MERCS;
    return 1.0 + RENOWN_SQUAD_HEALTH_PER_MERC * float(extra > 0 ? extra : 0);
}

// Threat's robot health: +step for each level past 1.
float RenownThreatHealthFactor(int threat, float step)
{
    return 1.0 + step * float(threat > 1 ? threat - 1 : 0);
}

// Per thousand stock robots that come as giants: from `start` on, `step`
// more for each level, at most `cap`.
int RenownThreatGiantPerMille(int threat, int start, int step, int cap)
{
    if (threat < start)
    {
        return 0;
    }
    int perMille = (threat - start + 1) * step;
    return perMille > cap ? cap : perMille;
}

// TF2's endless bots buy upgrades with waveIndex x cash each wave, and its
// Tanks get waveIndex x boost more health. These make both follow threat
// instead: the value TF2 multiplies by its wave index gives threat - 1 waves'
// worth. waveIndex is TF2's 0-based index of the wave about to start.
float RenownEndlessPerWave(int threat, int waveIndex, float perWave)
{
    if (threat <= 1)
    {
        return 0.0;
    }
    return perWave * float(threat - 1) / float(waveIndex > 1 ? waveIndex : 1);
}

// Stars for an Expedition: one for every ten waves, rounded at five, at most
// five. The waves are a merc's own (their session), never the server's.
int RenownExpeditionStars(int waves)
{
    if (waves <= 0)
    {
        return 0;
    }
    if (waves / 10 >= 5)
    {
        return 5;
    }
    return waves / 10 + (waves % 10 >= 5 ? 1 : 0);
}

// The run id of one merc's session: the map and the second it began. The
// API keeps one row per run id, server and merc, so saving it again after
// every wave updates the same row.
void FormatRenownSessionRunId(char[] runId, int maxlen, const char[] map, int startedAt)
{
    FormatEx(runId, maxlen, "%s-s%d", map, startedAt);
    SanitizeRunIdentifier(runId, maxlen);
}
