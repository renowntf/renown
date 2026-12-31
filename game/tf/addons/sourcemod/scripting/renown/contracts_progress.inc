#if defined _RENOWN_CONTRACTS_PROGRESS_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_PROGRESS_INCLUDED

// Contracts: progress, points, rewards and periods. Merc class filters are
// in contracts_index.inc. Included from contracts.inc.

// Finished contracts the API has not answered for yet.
#include "renown/contracts_done.inc"

// Weeks start on Tuesday 00:00 UTC: this many days after 1 January 1970, a
// Thursday. The same number as TUESDAY_DAY_INDEX in
// packages/game-data/src/lib/rotation-calendar.ts, which the API, the site
// and the rotations count weeks from (a game-data test checks the two match).
#define RENOWN_WEEK_START_DAY 5

// One matching event, counted "amount" times. A contract of its own gets its
// points for each. A bonus objective counts up to its own target, and pays
// its points into its contract for each count.
void ApplyContractProgress(int client, int contract, int amount)
{
#if defined RENOWN_ROBOT_TEST
    // A test build counts for the defenders' bots too (see robots.inc).
    if (!IsRenownRobotMerc(client) || amount <= 0)
#else
    if (!IsRenownPlayer(client) || !g_StateLoaded[client] || amount <= 0)
#endif
    {
        return;
    }
    RepeatRenownContractCredit(contract, amount);
    int parent = g_ContractParent[contract];
    if (parent == RENOWN_CONTRACT_NO_PARENT)
    {
        // Class mastery ranks go in order, one per stat check (class_mastery.inc).
        if (!RenownMasteryRankCounts(client, contract))
        {
            return;
        }
        AddContractPoints(client, contract, ScaleContractPoints(amount, g_ContractPoints[contract]), "");
        return;
    }
    if (parent < 0 || parent >= g_ContractCount || amount <= 0)
    {
        return;
    }
    EnsureContractPeriod(client, contract);
    if (g_ContractCompleted[client][contract] && !RestartRenownLoopContract(client, contract))
    {
        return;
    }
    int remaining = g_ContractTarget[contract] - g_ContractProgress[client][contract];
    // Staff can lower a goal below what a merc has: the next step finishes it.
    if (remaining < 0)
    {
        remaining = 0;
    }
    if (amount > remaining)
    {
        amount = remaining;
    }
    g_ContractProgress[client][contract] += amount;
    bool done = g_ContractProgress[client][contract] >= g_ContractTarget[contract];
    if (done)
    {
        g_ContractProgress[client][contract] = g_ContractTarget[contract];
        g_ContractCompleted[client][contract] = true;
    }
    EnsureContractPeriod(client, parent);
    if (g_ContractCompleted[client][parent] && !RestartRenownLoopContract(client, parent))
    {
        // The contract is done; the bonus still counts toward its own star.
        if (!g_RenownContractQuiet)
        {
            PrintHintText(client, "Bonus: %s\n%d / %d", g_ContractDisplayNames[contract], g_ContractProgress[client][contract], g_ContractTarget[contract]);
        }
    }
    else
    {
        AddContractPoints(client, parent, ScaleContractPoints(amount, g_ContractPoints[contract]), g_ContractDisplayNames[contract]);
    }
    if (done)
    {
        SavePlayerState(client);
        RenownChat(client, "Bonus complete: {value}%s{reset} (%s)", g_ContractDisplayNames[contract], g_ContractDisplayNames[parent]);
    }
}

int ScaleContractPoints(int amount, int points)
{
    if (points <= 1)
    {
        return amount;
    }
    // Far above any target, and safe to multiply.
    if (amount > 1000000)
    {
        amount = 1000000;
    }
    return amount * points;
}

// A looping contract the merc finished starts over at their next progress,
// whatever event it counts, and for that merc only: the others keep their
// count. False for every other contract, which stays done for its period.
bool RestartRenownLoopContract(int client, int contract)
{
    if (!StrEqual(g_ContractCadence[contract], "loop", false))
    {
        return false;
    }
    g_ContractProgress[client][contract] = 0;
    g_ContractCompleted[client][contract] = false;
    g_ContractShareBase[client][contract] = 0;
    RenownChat(client, "Contract starts over: {value}%s{reset}", g_ContractDisplayNames[contract]);
    return true;
}

#define RENOWN_POINTS_NONE 0
#define RENOWN_POINTS_COUNTED 1
#define RENOWN_POINTS_DONE 2

// Counts points on a contract of its own, up to its goal, with nothing said
// to the merc about the count. "amount" becomes the points counted. Returns
// RENOWN_POINTS_DONE when they finish it.
int CountContractPoints(int client, int contract, int &amount)
{
    if (amount <= 0)
    {
        return RENOWN_POINTS_NONE;
    }
    EnsureContractPeriod(client, contract);
    if (g_ContractCompleted[client][contract] && !RestartRenownLoopContract(client, contract))
    {
        return RENOWN_POINTS_NONE;
    }
    int remaining = g_ContractTarget[contract] - g_ContractProgress[client][contract];
    // Staff can lower a goal below what a merc has: the next step finishes it.
    if (remaining < 0)
    {
        remaining = 0;
    }
    if (amount > remaining)
    {
        amount = remaining;
    }
    g_ContractProgress[client][contract] += amount;
    if (g_ContractProgress[client][contract] < g_ContractTarget[contract])
    {
        return RENOWN_POINTS_COUNTED;
    }
    g_ContractProgress[client][contract] = g_ContractTarget[contract];
    g_ContractCompleted[client][contract] = true;
    NoteRenownMasteryRankDone(client, contract);
    NoteRenownContractDone(client, contract);
    return RENOWN_POINTS_DONE;
}

// Adds points to a contract of its own. "objective" names the bonus
// objective the points came from, or is empty.
void AddContractPoints(int client, int contract, int amount, const char[] objective)
{
    int counted = CountContractPoints(client, contract, amount);
    if (counted == RENOWN_POINTS_NONE)
    {
        return;
    }
    TraceRenownContractStep(client, contract, amount);
    if (counted == RENOWN_POINTS_DONE)
    {
        g_RenownContractQuiet = false;
        if (StrEqual(g_ContractCadence[contract], "daily", false))
        {
            OnDailyContractCompleted(client);
        }
        GrantContractRewards(client, contract);
        SavePlayerState(client);
        // The API pays nothing for a loop contract, which can end often.
        if (!StrEqual(g_ContractCadence[contract], "loop", false))
        {
            AskRenownDoneSync(client);
        }
        RenownChat(client, "Contract done: {value}%s{reset}", g_ContractDisplayNames[contract]);
    }
    else if (g_RenownContractQuiet)
    {
        return;
    }
    else if (objective[0] != '\0')
    {
        PrintHintText(client, "Contract: %s\n+%d CP  %s\n%d / %d CP", g_ContractDisplayNames[contract], amount, objective, g_ContractProgress[client][contract], g_ContractTarget[contract]);
    }
    else
    {
        PrintHintText(client, "Contract: %s\n%d / %d", g_ContractDisplayNames[contract], g_ContractProgress[client][contract], g_ContractTarget[contract]);
    }
}

// The message is one text for the whole team, and every merc has a count of
// their own. It shows the count when all have the same one, else only the
// goal: each merc's own hint has their count (AddContractPoints).
void SendSharedContractHint(int contract, const char[] objective)
{
    int counts[MAXPLAYERS + 1], mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client))
        {
            counts[mercs++] = g_ContractProgress[client][contract];
        }
    }
    char text[256], count[32], words[64];
    FormatRenownSharedCount(counts, mercs, g_ContractTarget[contract], count, sizeof(count));
    GetRenownObjectiveWords(objective, words, sizeof(words));
    FormatEx(text, sizeof(text), "TEAM CONTRACT\n%s\n%s%s%s", g_ContractDisplayNames[contract], words, words[0] == '\0' ? "" : "\n", count);
    ShowRenownSharedMessage(text);
    ShowRenownSideNotice(text);
}

// What a team objective counts, in words for the players. Empty for an
// objective without words: its id is never shown (#974).
void GetRenownObjectiveWords(const char[] objective, char[] buffer, int maxlen)
{
    static const char words[][][] = {
        { "protect-engineer", "Seconds kept alive" },
        { "protect-engineer-melee", "Robots the Engineers destroyed" },
        { "escort-courier", "Couriers delivered" },
        { "escort-leg", "Escort legs delivered" },
        { "escort-clear", "Escorts finished" },
        { "raid-point", "Points captured" },
        { "raid-clear", "Raids cleared" }
    };
    buffer[0] = '\0';
    for (int row = 0; row < sizeof(words); row++)
    {
        if (StrEqual(objective, words[row][0], false))
        {
            strcopy(buffer, maxlen, words[row][1]);
            return;
        }
    }
}

// "3 / 50" when every merc has the same count, else "Goal: 50".
void FormatRenownSharedCount(const int[] counts, int mercs, int target, char[] buffer, int maxlen)
{
    for (int merc = 1; merc < mercs; merc++)
    {
        if (counts[merc] != counts[0])
        {
            FormatEx(buffer, maxlen, "Goal: %d", target);
            return;
        }
    }
    FormatEx(buffer, maxlen, "%d / %d", mercs > 0 ? counts[0] : 0, target);
}

void ShowRenownSharedMessage(const char[] text)
{
    int gameText = CreateEntityByName("game_text_tf");
    if (gameText == -1)
    {
        return;
    }
    DispatchKeyValue(gameText, "message", text);
    DispatchKeyValue(gameText, "channel", "5");
    DispatchKeyValue(gameText, "x", "-1");
    DispatchKeyValue(gameText, "y", "0.16");
    DispatchKeyValue(gameText, "effect", "0");
    DispatchKeyValue(gameText, "color", "255 210 90");
    DispatchKeyValue(gameText, "fadein", "0.05");
    DispatchKeyValue(gameText, "fadeout", "0.25");
    DispatchKeyValue(gameText, "holdtime", "4.0");
    if (!DispatchSpawn(gameText) || !IsValidEntity(gameText))
    {
        if (IsValidEntity(gameText))
        {
            AcceptEntityInput(gameText, "Kill");
        }
        return;
    }
    AcceptEntityInput(gameText, "Display");
    CreateTimer(4.5, Timer_RemoveEntity, EntIndexToEntRef(gameText), TIMER_FLAG_NO_MAPCHANGE);
}

void GrantContractRewards(int client, int contract)
{
    RenownTrace("contract_done", "client=%d contract=%s", client, g_ContractIds[contract]);
    PlayRenownContractCompleteSound(client);
    // A Smissmas contract says what it pays in the holiday's words.
    if (IsRenownSmissmasContractId(g_ContractIds[contract]))
    {
        AnnounceRenownSmissmasContract(client, contract);
        return;
    }
    // Contract completion unlocks cosmetics/badges only. MvM credits remain
    // the sole XP source and tokens are earned from play, not a paid pass.
    if (g_ContractRewardCosmetic[contract][0] != '\0')
    {
        RenownChat(client, "Unlocked {item}%s{reset}", g_ContractRewardCosmetic[contract]);
    }
}

void EnsureContractPeriod(int client, int contract)
{
    if (IsSeasonPeriodPending(contract))
    {
        return;
    }
    int period = GetContractPeriod(contract);
    if (g_ContractPeriod[client][contract] != period)
    {
        KeepRenownOwedPeriod(client, contract);
        g_ContractPeriod[client][contract] = period;
        g_ContractProgress[client][contract] = 0;
        g_ContractCompleted[client][contract] = false;
        g_ContractShareBase[client][contract] = 0;
    }
}

int GetContractPeriod(int contract)
{
    int now = GetTime();
    if (StrEqual(g_ContractCadence[contract], "daily", false))
    {
        return now / 86400;
    }
    if (StrEqual(g_ContractCadence[contract], "weekly", false))
    {
        return GetRenownWeekNumber(now);
    }
    if (StrEqual(g_ContractCadence[contract], "season", false))
    {
        // One period per season, so a new season starts season contracts over.
        return g_RenownSeasonNumber;
    }
    return 0;
}

// The number of the Tuesday-to-Monday week a Unix time falls in, as weekly
// contracts and the weekly XP bank count it: contractWeekNumber in
// rotation-calendar.ts, so the API pays a weekly contract by the week this
// plugin resets it on. It is one higher than the rotation week number, so a
// week keeps the number its Thursday had when weeks ran Thursday to Wednesday.
int GetRenownWeekNumber(int now)
{
    return (now / 86400 - RENOWN_WEEK_START_DAY) / 7 + 1;
}

// A season contract whose period cannot be checked yet: the API has not named
// the season in force.
bool IsSeasonPeriodPending(int contract)
{
    return !g_RenownSeasonKnown && StrEqual(g_ContractCadence[contract], "season", false);
}

int FindContractIndex(const char[] contractId)
{
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (StrEqual(contractId, g_ContractIds[contract]))
        {
            return contract;
        }
    }
    return -1;
}

bool IsSafeIdentifier(const char[] value)
{
    if (value[0] == '\0')
    {
        return false;
    }
    for (int index = 0; value[index] != '\0'; index++)
    {
        char current = value[index];
        if ((current < 'a' || current > 'z') && (current < 'A' || current > 'Z') && (current < '0' || current > '9') && current != '_' && current != '-')
        {
            return false;
        }
    }
    return true;
}
