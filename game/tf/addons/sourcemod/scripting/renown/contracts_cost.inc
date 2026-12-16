#if defined _RENOWN_CONTRACTS_COST_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_COST_INCLUDED

// What contracts cost a server frame, measured while the self-test plays
// (#140). Only a test build measures; the calls do nothing in a normal one.
// A wave's line, against the 15 ms a frame has at 66 ticks a second:
//   [RENOWN TEST] BENCH contracts in wave 3: ...
// Included from contracts.inc.

#if defined RENOWN_TESTS
#include <profiler>

static Profiler s_CostTimer;
static int s_CostDepth;
static int s_CostStartTick;
static int s_CostTick;
static float s_CostTickMs;
static float s_CostWorstMs;
static float s_CostTotalMs;
static int s_CostCalls;
static int s_CostCredits;

void ResetRenownContractCost()
{
    s_CostStartTick = GetGameTickCount();
    s_CostTick = 0;
    s_CostTickMs = 0.0;
    s_CostWorstMs = 0.0;
    s_CostTotalMs = 0.0;
    s_CostCalls = 0;
    s_CostCredits = 0;
}
#endif

void StartRenownContractCost()
{
#if defined RENOWN_TESTS
    if (s_CostDepth++ > 0)
    {
        return;
    }
    if (s_CostTimer == null)
    {
        s_CostTimer = new Profiler();
    }
    s_CostTimer.Start();
#endif
}

void StopRenownContractCost()
{
#if defined RENOWN_TESTS
    if (--s_CostDepth > 0)
    {
        return;
    }
    s_CostTimer.Stop();
    float ms = s_CostTimer.Time * 1000.0;
    int tick = GetGameTickCount();
    if (tick != s_CostTick)
    {
        s_CostTick = tick;
        s_CostTickMs = 0.0;
    }
    s_CostTickMs += ms;
    s_CostTotalMs += ms;
    s_CostCalls++;
    if (s_CostTickMs > s_CostWorstMs)
    {
        s_CostWorstMs = s_CostTickMs;
    }
#endif
}

// The self-test has one stand-in merc. Every count it gets is repeated for 31
// more, on player slots the server does not have, so a wave costs what it
// would with 32 mercs who all earn the same.
void RepeatRenownContractCredit(int contract, int amount)
{
#if defined RENOWN_TESTS && defined RENOWN_ROBOT_TEST
    s_CostCredits++;
    for (int slot = MaxClients + 1; slot <= MaxClients + 31 && slot < MAXPLAYERS; slot++)
    {
        EnsureContractPeriod(slot, contract);
        int progress = g_ContractProgress[slot][contract] + amount;
        g_ContractProgress[slot][contract] = progress > g_ContractTarget[contract] ? g_ContractTarget[contract] : progress;
        s_CostCredits++;
    }
#else
    #pragma unused contract
    #pragma unused amount
#endif
}

void ReportRenownContractCost(int wave)
{
#if defined RENOWN_TESTS
    int ticks = GetGameTickCount() - s_CostStartTick;
    if (ticks > 0)
    {
        float perTick = s_CostTotalMs / float(ticks);
        PrintToServer("[RENOWN TEST] BENCH contracts in wave %d: %d of them, %d events and saves, %d counts, %d frames; %.4f ms a frame on average (%.3f%% of 15 ms), worst frame %.2f ms", wave, g_ContractCount, s_CostCalls, s_CostCredits, ticks, perTick, perTick / 15.0 * 100.0, s_CostWorstMs);
    }
    ResetRenownContractCost();
#else
    #pragma unused wave
#endif
}
