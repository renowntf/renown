#if defined _RENOWN_SURGES_CLAIMS_INCLUDED
    #endinput
#endif
#define _RENOWN_SURGES_CLAIMS_INCLUDED

// What each merc earned in each surge event on this server, for the sync's
// "surges" (renown-sync-schema.ts). Each one is a running total for one
// merc, event and connection: the API pays only the part it has not paid
// before, at most the event's cap over every server (surge-claims.ts), and
// sends it back as XP grants. Included from surges.inc.

#define RENOWN_SURGE_CLAIMS_MAX 4
// SURGE_BONUS_CAP in game-data surges.ts: most XP one merc gets from one
// event. The API holds it over every server; this one only keeps a merc from
// being told about XP that will never come.
#define RENOWN_SURGE_RUSH_CAP 3000
#define RENOWN_SURGE_STORM_CAP 10000
#define RENOWN_SURGE_CLAIM_SLOTS ((MAXPLAYERS + 1) * RENOWN_SURGE_CLAIMS_MAX)

// Slot client * RENOWN_SURGE_CLAIMS_MAX + n. An empty slot has no id.
char g_RenownSurgeClaimIds[RENOWN_SURGE_CLAIM_SLOTS][RENOWN_SURGE_ID_LENGTH];
RenownSurgeKind g_RenownSurgeClaimKinds[RENOWN_SURGE_CLAIM_SLOTS];
int g_RenownSurgeClaimFirst[RENOWN_SURGE_CLAIM_SLOTS];
int g_RenownSurgeClaimLast[RENOWN_SURGE_CLAIM_SLOTS];
int g_RenownSurgeClaimEnds[RENOWN_SURGE_CLAIM_SLOTS];
int g_RenownSurgeClaimXp[RENOWN_SURGE_CLAIM_SLOTS];
// The connection the slots belong to: a new merc in the slot starts empty.
int g_RenownSurgeClaimUserId[MAXPLAYERS + 1];
// When the last sync with this merc's totals was built (API clock).
int g_RenownSurgeSyncBuiltAt[MAXPLAYERS + 1];
// And its number (contracts_done.inc).
int g_RenownSurgeSyncNumber[MAXPLAYERS + 1];

int GetRenownSurgeCap(RenownSurgeKind kind)
{
    return kind == Surge_Overcharge ? RENOWN_SURGE_STORM_CAP : RENOWN_SURGE_RUSH_CAP;
}

void ClearRenownSurgeClaims(int client, int userId)
{
    for (int slot = client * RENOWN_SURGE_CLAIMS_MAX; slot < (client + 1) * RENOWN_SURGE_CLAIMS_MAX; slot++)
    {
        g_RenownSurgeClaimIds[slot][0] = '\0';
        g_RenownSurgeClaimKinds[slot] = Surge_None;
        g_RenownSurgeClaimXp[slot] = 0;
    }
    g_RenownSurgeClaimUserId[client] = userId;
    g_RenownSurgeSyncBuiltAt[client] = 0;
    g_RenownSurgeSyncNumber[client] = 0;
}

// The slot of this event for the merc: the one it has, else an empty one,
// else the one whose event ended first.
int PickRenownSurgeClaimSlot(int client, const char[] id)
{
    int first = client * RENOWN_SURGE_CLAIMS_MAX;
    int pick = -1;
    for (int slot = first; slot < first + RENOWN_SURGE_CLAIMS_MAX; slot++)
    {
        if (StrEqual(g_RenownSurgeClaimIds[slot], id))
        {
            return slot;
        }
        if (g_RenownSurgeClaimIds[slot][0] == '\0')
        {
            if (pick < 0 || g_RenownSurgeClaimIds[pick][0] != '\0')
            {
                pick = slot;
            }
        }
        else if (pick < 0 || (g_RenownSurgeClaimIds[pick][0] != '\0' && g_RenownSurgeClaimEnds[slot] < g_RenownSurgeClaimEnds[pick]))
        {
            pick = slot;
        }
    }
    g_RenownSurgeClaimIds[pick][0] = '\0';
    g_RenownSurgeClaimXp[pick] = 0;
    return pick;
}

// Adds a bonus to the merc's total for an event; answers the part that fits
// under the event's cap.
int AddRenownSurgeClaim(int client, int userId, const char[] id, RenownSurgeKind kind, int endsAt, int at, int xp)
{
    // Slot 0 is never a merc's; the tests use it.
    if (client < 0 || client > MaxClients || id[0] == '\0' || kind == Surge_None || xp <= 0)
    {
        return 0;
    }
    if (g_RenownSurgeClaimUserId[client] != userId)
    {
        ClearRenownSurgeClaims(client, userId);
    }
    int slot = PickRenownSurgeClaimSlot(client, id);
    int room = GetRenownSurgeCap(kind) - g_RenownSurgeClaimXp[slot];
    int added = xp < room ? xp : room;
    if (added <= 0)
    {
        return 0;
    }
    if (g_RenownSurgeClaimIds[slot][0] == '\0')
    {
        strcopy(g_RenownSurgeClaimIds[slot], RENOWN_SURGE_ID_LENGTH, id);
        g_RenownSurgeClaimKinds[slot] = kind;
        g_RenownSurgeClaimFirst[slot] = at;
        g_RenownSurgeClaimEnds[slot] = endsAt;
    }
    g_RenownSurgeClaimLast[slot] = at;
    g_RenownSurgeClaimXp[slot] += added;
    return added;
}

// The event on now that is `kind`, with its id and end; false when none is.
bool GetRenownSurgeOn(RenownSurgeKind kind, char[] id, int maxlen, int &endsAt)
{
    int index = FindRenownSurgeAt(RenownSurgeNow());
    if (index < 0 || g_RenownSurgePlanKinds[index] != kind)
    {
        return false;
    }
    strcopy(id, maxlen, g_RenownSurgePlanIds[index]);
    endsAt = g_RenownSurgePlanEnds[index];
    return true;
}

// Double XP Rush: one more 1x of `credits`, reported for the API to pay.
// Answers the XP reported, for the merc's XP hint; it is not granted here.
int ReportRenownRushBonus(int client, int credits)
{
    char id[RENOWN_SURGE_ID_LENGTH];
    int endsAt;
    if (!IsRenownPlayer(client) || credits <= 0 || IsRenownProgressPaused(client) || !GetRenownSurgeOn(Surge_DoubleXp, id, sizeof(id), endsAt))
    {
        return 0;
    }
    int bonus = SaturatingAdd(0, credits * RENOWN_SURGE_RUSH_BONUS_PERCENT / 100);
    return AddRenownSurgeClaim(client, GetClientUserId(client), id, Surge_DoubleXp, endsAt, RenownSurgeNow(), bonus);
}

// Overcharge Storm: half again of a charged robot's bounty, in Expeditions.
int ReportRenownStormKillBonus(int client, int bounty)
{
    char id[RENOWN_SURGE_ID_LENGTH];
    int endsAt;
    if (g_Mode != Mode_Expedition || !IsRenownPlayer(client) || bounty <= 0 || IsRenownProgressPaused(client) || !GetRenownSurgeOn(Surge_Overcharge, id, sizeof(id), endsAt))
    {
        return 0;
    }
    int bonus = bounty * RENOWN_STORM_KILL_BONUS_PERCENT / 100;
    return AddRenownSurgeClaim(client, GetClientUserId(client), id, Surge_Overcharge, endsAt, RenownSurgeNow(), bonus);
}

#if defined _ripext_included_
// "surges": this merc's totals, when there are any.
void AddRenownSurgeSync(int client, JSONObject payload)
{
    if (!IsRenownPlayer(client) || g_RenownSurgeClaimUserId[client] != GetClientUserId(client))
    {
        return;
    }
    JSONArray surges = new JSONArray();
    char kind[16];
    int first = client * RENOWN_SURGE_CLAIMS_MAX;
    for (int slot = first; slot < first + RENOWN_SURGE_CLAIMS_MAX; slot++)
    {
        if (g_RenownSurgeClaimIds[slot][0] == '\0' || g_RenownSurgeClaimXp[slot] <= 0)
        {
            continue;
        }
        JSONObject claim = new JSONObject();
        claim.SetInt("firstAt", g_RenownSurgeClaimFirst[slot]);
        claim.SetString("id", g_RenownSurgeClaimIds[slot]);
        GetRenownSurgeKindName(g_RenownSurgeClaimKinds[slot], kind, sizeof(kind));
        claim.SetString("kind", kind);
        claim.SetInt("lastAt", g_RenownSurgeClaimLast[slot]);
        claim.SetInt("xp", g_RenownSurgeClaimXp[slot]);
        surges.Push(claim);
        delete claim;
    }
    if (surges.Length > 0)
    {
        payload.Set("surges", surges);
        g_RenownSurgeSyncBuiltAt[client] = RenownSurgeNow();
        g_RenownSurgeSyncNumber[client] = g_RenownSyncNumber[client];
    }
    delete surges;
}

// The API took a sync. Its "surges" says what became of the totals in it;
// without one they could not be saved, and are sent again.
void AcknowledgeRenownSurgeClaims(int client, HTTPResponse response, int caller)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client) || g_RenownSurgeClaimUserId[client] != GetClientUserId(client))
    {
        return;
    }
    JSONObject surges = GetRenownAnswerObject(response, "surges");
    bool saved = surges != null;
    delete surges;
    AnswerRenownSurgeClaims(client, GetRenownAnsweredSync(client, caller), saved);
}
#endif

// A total built after its event ended was the last one: once the sync that
// carried it (number "answered") saved it, it is not sent again.
void AnswerRenownSurgeClaims(int client, int answered, bool saved)
{
    if (saved && answered == g_RenownSurgeSyncNumber[client])
    {
        ForgetRenownSettledSurgeClaims(client, g_RenownSurgeSyncBuiltAt[client]);
    }
}

void ForgetRenownSettledSurgeClaims(int client, int builtAt)
{
    int first = client * RENOWN_SURGE_CLAIMS_MAX;
    for (int slot = first; slot < first + RENOWN_SURGE_CLAIMS_MAX; slot++)
    {
        if (g_RenownSurgeClaimIds[slot][0] != '\0' && builtAt >= g_RenownSurgeClaimEnds[slot])
        {
            g_RenownSurgeClaimIds[slot][0] = '\0';
            g_RenownSurgeClaimXp[slot] = 0;
        }
    }
}

#include "renown/surges_tests.inc"
