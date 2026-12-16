#if defined _RENOWN_EXP_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_RULES_INCLUDED

// Free-for-all Expeditions: the pure rules. Every number comes in as a
// parameter, so the unit tests (exp_tests.inc) check them without players.
// The state and the cvars that feed them are in exp_endless.inc and
// exp_session.inc.

// The mercs a server takes: the cvar, or fewer when the player slots could
// not also hold TF2's robots and two spare slots (a 32-slot server with
// TF2's 22 robots takes 8 mercs).
int RenownExpeditionMercCap(int mercCap, int robots, int maxClients)
{
    int room = maxClients - robots - 2;
    if (mercCap > room)
    {
        mercCap = room;
    }
    return mercCap < 1 ? 1 : mercCap;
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
