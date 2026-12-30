#if defined _RENOWN_LIVE_TOTALS_INCLUDED
    #endinput
#endif
#define _RENOWN_LIVE_TOTALS_INCLUDED

// The scoreboard's numbers for the whole run (#218). TF2's Mann vs. Machine
// scoreboard counts each wave on its own (the player resource shows the
// round's stats), so the Squad panel of the live match page and the run's
// end screen started again at 0 every wave. Here each merc's numbers are
// added up over the run: when one drops (a new wave), what it had is
// carried. They are read on every live report and at each wave's start and
// end, so a drop is seen before the new wave passes the old number.
// Included from live.inc.

enum
{
    LiveScore_Damage,
    LiveScore_TankDamage,
    LiveScore_Healing,
    LiveScore_Credits,
    LiveScore_Support,
    LiveScore_Count,
};

// Whose numbers a slot holds: one user ID in one run.
int g_LiveScoreUserId[MAXPLAYERS + 1];
int g_LiveScoreSerial[MAXPLAYERS + 1];
// What the scoreboard showed last, and what earlier waves had.
int g_LiveScoreLast[MAXPLAYERS + 1][LiveScore_Count];
int g_LiveScoreCarry[MAXPLAYERS + 1][LiveScore_Count];
// The merc got back what they had before they left in this run.
bool g_LiveScoreBack[MAXPLAYERS + 1];

// One number over the run. Answers the run's total.
int AddUpRenownScore(int &last, int &carry, int value)
{
    if (value < last)
    {
        carry += last;
    }
    last = value;
    return carry + value;
}

// A merc's scoreboard number (-1 when this build of TF2 does not publish
// it) as the run's total, or -1.
int AddUpRenownLiveScore(int client, int kind, int value)
{
    char key[32];
    GetRenownWaveCreditKey(client, key, sizeof(key));
    return AddUpRenownSlotScore(client, GetClientUserId(client), key, kind, value);
}

int AddUpRenownSlotScore(int client, int userId, const char[] key, int kind, int value)
{
    if (g_LiveScoreUserId[client] != userId || g_LiveScoreSerial[client] != g_LiveRunSerial)
    {
        g_LiveScoreUserId[client] = userId;
        g_LiveScoreSerial[client] = g_LiveRunSerial;
        for (int index = 0; index < LiveScore_Count; index++)
        {
            g_LiveScoreLast[client][index] = 0;
            g_LiveScoreCarry[client][index] = 0;
        }
        g_LiveScoreBack[client] = false;
    }
    BringBackRenownLiveScores(client, key);
    if (value < 0)
    {
        return -1;
    }
    return AddUpRenownScore(g_LiveScoreLast[client][kind], g_LiveScoreCarry[client][kind], value);
}

// Once for each connection, as soon as Steam has confirmed the merc (`key`,
// their SteamID64). Their scoreboard may have been read before that.
void BringBackRenownLiveScores(int client, const char[] key)
{
    if (g_LiveScoreBack[client] || key[0] == '\0')
    {
        return;
    }
    g_LiveScoreBack[client] = true;
    int kept[LiveScore_Count];
    if (!GetRenownRunTotals("score", key, kept, sizeof(kept)))
    {
        return;
    }
    for (int index = 0; index < LiveScore_Count; index++)
    {
        g_LiveScoreCarry[client][index] += kept[index];
    }
}

// Every kind of number as the scoreboard shows it now.
void ReadRenownLiveScores(int client, int now[LiveScore_Count])
{
    int resource = GetPlayerResourceEntity();
    now[LiveScore_Damage] = ReadRenownLiveScore(resource, "m_iDamage", client);
    now[LiveScore_TankDamage] = ReadRenownLiveScore(resource, "m_iDamageBoss", client);
    now[LiveScore_Healing] = ReadRenownLiveScore(resource, "m_iHealing", client);
    now[LiveScore_Credits] = ReadRenownLiveScore(resource, "m_iCurrencyCollected", client);
    now[LiveScore_Support] = ReadRenownLiveSupport(resource, client);
}

// The slot's totals start at 0 with the scoreboard at `now`, plus what was
// kept under `key`. With no key nothing is given back later either.
void StartRenownSlotScores(int client, int userId, const char[] key, const int now[LiveScore_Count])
{
    g_LiveScoreUserId[client] = userId;
    g_LiveScoreSerial[client] = g_LiveRunSerial;
    for (int index = 0; index < LiveScore_Count; index++)
    {
        g_LiveScoreLast[client][index] = NonNegativeRenownLive(now[index]);
        g_LiveScoreCarry[client][index] = -g_LiveScoreLast[client][index];
    }
    g_LiveScoreBack[client] = false;
    BringBackRenownLiveScores(client, key);
    g_LiveScoreBack[client] = true;
}

// The merc leaves: their totals wait for them (run_totals.inc).
void KeepRenownLiveScores(int client, int userId, const char[] key)
{
    if (g_LiveScoreUserId[client] != userId || g_LiveScoreSerial[client] != g_LiveRunSerial)
    {
        return;
    }
    BringBackRenownLiveScores(client, key);
    int kept[LiveScore_Count];
    for (int index = 0; index < LiveScore_Count; index++)
    {
        kept[index] = g_LiveScoreCarry[client][index] + g_LiveScoreLast[client][index];
    }
    KeepRenownRunTotals("score", key, kept, sizeof(kept));
}

// The Support column of the scoreboard: these four together.
int ReadRenownLiveSupport(int resource, int client)
{
    return NonNegativeRenownLive(ReadRenownLiveScore(resource, "m_iDamageAssist", client))
        + NonNegativeRenownLive(ReadRenownLiveScore(resource, "m_iHealingAssist", client))
        + NonNegativeRenownLive(ReadRenownLiveScore(resource, "m_iDamageBlocked", client))
        + NonNegativeRenownLive(ReadRenownLiveScore(resource, "m_iBonusPoints", client)) * 25;
}

// Reads every merc's numbers, at a wave's start and end. At the end it logs
// the squad's damage over the run beside this wave's scoreboard.
void SampleRenownLiveScores(int wave, bool cleared)
{
    int resource = GetPlayerResourceEntity();
    int total = 0, board = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownLiveMerc(client))
        {
            continue;
        }
        int damage = ReadRenownLiveScore(resource, "m_iDamage", client);
        total += NonNegativeRenownLive(AddUpRenownLiveScore(client, LiveScore_Damage, damage));
        board += NonNegativeRenownLive(damage);
        AddUpRenownLiveScore(client, LiveScore_TankDamage, ReadRenownLiveScore(resource, "m_iDamageBoss", client));
        AddUpRenownLiveScore(client, LiveScore_Healing, ReadRenownLiveScore(resource, "m_iHealing", client));
        AddUpRenownLiveScore(client, LiveScore_Credits, ReadRenownLiveScore(resource, "m_iCurrencyCollected", client));
        AddUpRenownLiveScore(client, LiveScore_Support, ReadRenownLiveSupport(resource, client));
    }
    if (cleared)
    {
        RenownTrace("live_totals", "wave=%d run_damage=%d wave_board=%d", wave, total, board);
        LogMessage("Renown live totals after wave %d: the squad's damage over the run is %d (this wave's scoreboard: %d)", wave, total, board);
    }
}

#if defined RENOWN_TESTS
// A number that drops with a new wave carries what it had (#218).
public void RenownTest_LiveTotals()
{
    int last = 0, carry = 0;
    AssertEq("wave 1 counts up", AddUpRenownScore(last, carry, 100), 100);
    AssertEq("to its end", AddUpRenownScore(last, carry, 250), 250);
    AssertEq("wave 2 starts at 0 on the scoreboard, not in the run", AddUpRenownScore(last, carry, 0), 250);
    AssertEq("and adds to it", AddUpRenownScore(last, carry, 40), 290);
    AssertEq("read twice, counted once", AddUpRenownScore(last, carry, 40), 290);
    AssertEq("wave 3 seen only once it passed 0", AddUpRenownScore(last, carry, 10), 300);
}
#endif
