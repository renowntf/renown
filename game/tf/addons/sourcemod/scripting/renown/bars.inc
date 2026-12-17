#if defined _RENOWN_BARS_INCLUDED
    #endinput
#endif
#define _RENOWN_BARS_INCLUDED

// Australium bars, Renown's one currency. Bars live in the renown.tf wallet
// only, so nothing is paid or spent here: the plugin asks the API to pay what
// a merc earns in play (career and season levels, a Chaos robot's crystal)
// and to sell spells and imprints (spellshop.inc), and keeps a copy of the
// balance to show, from the player config (player_config.inc) and from the
// answer to every grant and purchase.
//
// The old Spell Shards are gone. Their cookie (renown_spell_shards) is never
// written again: it is the record of the old balance, sent with the player
// config and the sync, which the API turns into bars once (5 to 1).

// Grants waiting for the API, per merc. Each career rank, season level and
// crystal is paid once by the API, so a grant sent twice is safe.
#define RENOWN_BAR_GRANT_MAX 16
#define RENOWN_BAR_GRANT_ID_LENGTH 49
// The levels a grant may name (the API's own bounds).
#define RENOWN_BAR_GRANT_LEVEL_MIN 2
#define RENOWN_BAR_GRANT_LEVEL_MAX 1200
// The old balance as the player config sends it, at most this.
#define RENOWN_BARS_OLD_BALANCE_CAP 1000000
// What the API pays (game-data BAR_EARNINGS), for the guide only.
#define RENOWN_BARS_CAREER_LEVEL 1
#define RENOWN_BARS_SEASON_LEVEL 2

enum RenownBarGrantKind
{
    BarGrant_CareerLevel,
    BarGrant_SeasonLevel,
    BarGrant_ChaosCrystal,
};

// The wallet as the API last told it, -1 while unknown.
int g_RenownBars[MAXPLAYERS + 1] = { -1, ... };

RenownBarGrantKind g_RenownBarGrantKinds[MAXPLAYERS + 1][RENOWN_BAR_GRANT_MAX];
int g_RenownBarGrantLevels[MAXPLAYERS + 1][RENOWN_BAR_GRANT_MAX];
char g_RenownBarGrantIds[MAXPLAYERS + 1][RENOWN_BAR_GRANT_MAX][RENOWN_BAR_GRANT_ID_LENGTH];
int g_RenownBarGrantCount[MAXPLAYERS + 1];
// How many of the first grants the request out now holds, 0 when none is out.
int g_RenownBarGrantSending[MAXPLAYERS + 1];
// Makes every crystal's id unique on this server.
int g_RenownBarCrystalSerial;

// The one purchase a merc may have out at a time (spellshop.inc). The slot
// is -1 for a spell bought in !spells.
bool g_RenownShopPending[MAXPLAYERS + 1];
int g_RenownShopPendingItem[MAXPLAYERS + 1];
int g_RenownShopPendingSlot[MAXPLAYERS + 1];
bool g_RenownShopPendingMenu[MAXPLAYERS + 1];

// From OnClientPutInServer and OnClientDisconnect: the balance, the grants
// and the purchase belong to the merc who held the slot. Grants not paid yet
// leave with the merc: the API pays each one once anyway.
void ResetRenownBarsClient(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownBars[client] = -1;
    g_RenownBarGrantCount[client] = 0;
    g_RenownBarGrantSending[client] = 0;
    g_RenownShopPending[client] = false;
    g_RenownShopPendingItem[client] = -1;
    g_RenownShopPendingSlot[client] = -1;
    g_RenownShopPendingMenu[client] = false;
}

// -1 while the API has not said.
int GetRenownBars(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return -1;
    }
    return g_RenownBars[client];
}

// A balance from the API. Below 0 (null, missing) keeps the last one.
void SetRenownBars(int client, int bars)
{
    if (client < 1 || client > MaxClients || bars < 0)
    {
        return;
    }
    g_RenownBars[client] = bars;
}

// "1 Australium bar", "1,234 Australium bars".
void FormatRenownBarCount(int bars, char[] buffer, int maxlen)
{
    char number[16];
    FormatRenownThousands(bars < 0 ? 0 : bars, number, sizeof(number));
    FormatEx(buffer, maxlen, "%s Australium bar%s", number, bars == 1 ? "" : "s");
}

// The balance for a menu line, or that it has not loaded.
void FormatRenownBarBalance(int bars, char[] buffer, int maxlen)
{
    if (bars < 0)
    {
        strcopy(buffer, maxlen, "Australium bars not loaded yet");
        return;
    }
    FormatRenownBarCount(bars, buffer, maxlen);
}

// The old balance as the player config sends it.
int ClampRenownOldBalance(int balance)
{
    if (balance < 0)
    {
        return 0;
    }
    return balance > RENOWN_BARS_OLD_BALANCE_CAP ? RENOWN_BARS_OLD_BALANCE_CAP : balance;
}

// The old balance is told once per merc, when there was one.
bool ShouldRenownTellBarConversion(int oldBalance, bool told)
{
    return oldBalance > 0 && !told;
}

// The one time a merc hears their old balance is now bars.
void TellRenownBarConversion(int client, int oldBalance, int bars)
{
    char amount[48];
    FormatRenownBarCount(bars, amount, sizeof(amount));
    RenownChat(client, "Your old spell balance of %d is now {item}%s{reset}", oldBalance, amount);
    RenownChat(client, "Spells and imprints cost Australium bars now");
}

// ---- Grants -------------------------------------------------------------

int CountRenownBarGrants(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return 0;
    }
    return g_RenownBarGrantCount[client];
}

// False when the queue is full: that grant is not paid.
bool QueueRenownBarGrant(int client, RenownBarGrantKind kind, int level, const char[] id = "")
{
    if (client < 1 || client > MaxClients)
    {
        return false;
    }
    int count = g_RenownBarGrantCount[client];
    if (count >= RENOWN_BAR_GRANT_MAX)
    {
        RenownTrace("bars", "client=%d grant_queue_full=1", client);
        return false;
    }
    g_RenownBarGrantKinds[client][count] = kind;
    g_RenownBarGrantLevels[client][count] = level;
    strcopy(g_RenownBarGrantIds[client][count], RENOWN_BAR_GRANT_ID_LENGTH, id);
    g_RenownBarGrantCount[client] = count + 1;
    return true;
}

// One grant per level reached, after from up to to. Returns how many.
int QueueRenownLevelBarGrants(int client, RenownBarGrantKind kind, int from, int to)
{
    int queued = 0;
    for (int level = from + 1; level <= to; level++)
    {
        if (level < RENOWN_BAR_GRANT_LEVEL_MIN || level > RENOWN_BAR_GRANT_LEVEL_MAX)
        {
            continue;
        }
        if (!QueueRenownBarGrant(client, kind, level))
        {
            break;
        }
        queued++;
    }
    return queued;
}

// A crystal's id: unique on this server, [a-z0-9-] only.
bool QueueRenownCrystalBarGrant(int client)
{
    if (client < 1 || client > MaxClients || !IsClientInGame(client))
    {
        return false;
    }
    char id[RENOWN_BAR_GRANT_ID_LENGTH];
    g_RenownBarCrystalSerial++;
    FormatEx(id, sizeof(id), "%d-%d-%d", GetTime(), GetClientUserId(client), g_RenownBarCrystalSerial);
    return QueueRenownBarGrant(client, BarGrant_ChaosCrystal, 0, id);
}

// The first count grants are done with: paid, or turned away for good.
void DropRenownBarGrants(int client, int count)
{
    if (client < 1 || client > MaxClients || count <= 0)
    {
        return;
    }
    int total = g_RenownBarGrantCount[client];
    if (count >= total)
    {
        g_RenownBarGrantCount[client] = 0;
        return;
    }
    for (int index = count; index < total; index++)
    {
        g_RenownBarGrantKinds[client][index - count] = g_RenownBarGrantKinds[client][index];
        g_RenownBarGrantLevels[client][index - count] = g_RenownBarGrantLevels[client][index];
        strcopy(g_RenownBarGrantIds[client][index - count], RENOWN_BAR_GRANT_ID_LENGTH, g_RenownBarGrantIds[client][index]);
    }
    g_RenownBarGrantCount[client] = total - count;
}

// "+3 Australium bars (level up), 57 total". levels and crystals: what the
// answered grants were, so the line says where the bars came from.
void AnnounceRenownBarsPaid(int client, int paid, bool levels, bool crystals)
{
    if (paid <= 0 || !IsRenownPlayer(client))
    {
        return;
    }
    char amount[48], reason[24];
    FormatRenownBarCount(paid, amount, sizeof(amount));
    reason[0] = '\0';
    if (levels && !crystals)
    {
        strcopy(reason, sizeof(reason), " (level up)");
    }
    else if (crystals && !levels)
    {
        strcopy(reason, sizeof(reason), " from a crystal");
    }
    int bars = GetRenownBars(client);
    if (bars >= 0)
    {
        RenownChat(client, "{item}+%s{reset}%s, %d total", amount, reason, bars);
    }
    else
    {
        RenownChat(client, "{item}+%s{reset}%s", amount, reason);
    }
    RenownPlayClientSound(client, RENOWN_SOUND_CURRENCY);
}

#if defined _ripext_included_
// Sends the merc's waiting grants, unless a request is out already. What is
// not sent now goes with the next periodic sync (Timer_RenownSync).
void SendRenownBarGrants(int client)
{
    if (CountRenownBarGrants(client) <= 0 || g_RenownBarGrantSending[client] > 0)
    {
        return;
    }
    // The self-test's stand-in mercs are bots: they never reach the API.
    if (!IsClientInGame(client) || IsFakeClient(client))
    {
        return;
    }
    char url[256], token[256], serverId[64], steamId[32];
    if (!GetRenownServerEndpoint("/bars/server-grant", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0'
        || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    int count = g_RenownBarGrantCount[client];
    JSONArray grants = new JSONArray();
    for (int index = 0; index < count; index++)
    {
        JSONObject grant = new JSONObject();
        switch (g_RenownBarGrantKinds[client][index])
        {
            case BarGrant_CareerLevel:
            {
                grant.SetString("kind", "career-level");
                grant.SetInt("level", g_RenownBarGrantLevels[client][index]);
            }
            case BarGrant_SeasonLevel:
            {
                grant.SetString("kind", "season-level");
                grant.SetInt("level", g_RenownBarGrantLevels[client][index]);
            }
            default:
            {
                grant.SetString("kind", "chaos-crystal");
                grant.SetString("id", g_RenownBarGrantIds[client][index]);
            }
        }
        grants.Push(grant);
        delete grant;
    }
    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.Set("grants", grants);
    delete grants;
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    request.Post(payload, OnRenownBarGrantResponse, GetClientUserId(client));
    delete payload;
    g_RenownBarGrantSending[client] = count;
}

// Every merc's waiting grants again, from Timer_RenownSync.
void SendAllRenownBarGrants()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client))
        {
            SendRenownBarGrants(client);
        }
    }
}

public void OnRenownBarGrantResponse(HTTPResponse response, any userId)
{
    // Matched by user ID: the slot may hold another merc by now, and the
    // grants of one who left were dropped with them.
    int client = GetClientOfUserId(userId);
    if (client == 0)
    {
        return;
    }
    int sent = g_RenownBarGrantSending[client];
    g_RenownBarGrantSending[client] = 0;
    if (sent <= 0)
    {
        return;
    }
    int status = view_as<int>(response.Status);
    if (status < 200 || status >= 500 || (status >= 300 && status < 400))
    {
        // Busy or no answer: they wait for the next sync.
        RenownTrace("bars", "client=%d grants=%d status=%d kept=1", client, sent, status);
        return;
    }
    bool levels = false, crystals = false;
    for (int index = 0; index < sent && index < g_RenownBarGrantCount[client]; index++)
    {
        if (g_RenownBarGrantKinds[client][index] == BarGrant_ChaosCrystal)
        {
            crystals = true;
        }
        else
        {
            levels = true;
        }
    }
    DropRenownBarGrants(client, sent);
    if (status >= 400)
    {
        // An old API (404) or a grant it will never take (400).
        RenownTrace("bars", "client=%d grants=%d status=%d dropped=1", client, sent, status);
        return;
    }
    char contentType[64];
    if (IsRenownJsonContent(response, contentType, sizeof(contentType)) && response.Data != null)
    {
        JSONObject data = view_as<JSONObject>(response.Data);
        SetRenownBars(client, ReadRenownJsonInt(data, "bars", -1));
        AnnounceRenownBarsPaid(client, ReadRenownJsonInt(data, "paid", 0), levels, crystals);
    }
    // Grants queued while this one was out.
    SendRenownBarGrants(client);
}
#endif
