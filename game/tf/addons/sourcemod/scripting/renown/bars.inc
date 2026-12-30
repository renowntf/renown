#if defined _RENOWN_BARS_INCLUDED
    #endinput
#endif
#define _RENOWN_BARS_INCLUDED

// Australium bars, Renown's one currency. Bars live in the renown.tf wallet
// only, so nothing is paid or spent here: the plugin asks the API to pay what
// a merc earns in play (levels, a Chaos robot's crystal, bars found in a match)
// and to sell spells and imprints (spellshop.inc), and keeps a copy of the
// balance to show, from the player config (player_config.inc) and from the
// answer to every grant and purchase.
//
// The old Spell Shards are gone. Their cookie (renown_spell_shards) is never
// written again: it is the record of the old balance, sent with the player
// config and the sync, which the API turns into bars once (5 to 1).

// Grants waiting for the API, per merc: the next ones to send, the rest are
// in SQLite (bars_queue.inc). Each career rank, season level and crystal is
// paid once by the API, so a grant sent twice is safe.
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
    // Found in a match (bar_drops.inc), the level is how many bars. New kinds
    // go last: the numbers are in SQLite.
    BarGrant_GoldBar,
    BarGrant_BarBundle,
};

// The wallet as the API last told it, -1 while unknown.
int g_RenownBars[MAXPLAYERS + 1] = { -1, ... };

RenownBarGrantKind g_RenownBarGrantKinds[MAXPLAYERS + 1][RENOWN_BAR_GRANT_MAX];
int g_RenownBarGrantLevels[MAXPLAYERS + 1][RENOWN_BAR_GRANT_MAX];
// The season a season level was reached in, -1 while the API had not named it.
int g_RenownBarGrantSeasons[MAXPLAYERS + 1][RENOWN_BAR_GRANT_MAX];
char g_RenownBarGrantIds[MAXPLAYERS + 1][RENOWN_BAR_GRANT_MAX][RENOWN_BAR_GRANT_ID_LENGTH];
int g_RenownBarGrantCount[MAXPLAYERS + 1];
// How many of the first grants the request out now holds, 0 when none is out.
int g_RenownBarGrantSending[MAXPLAYERS + 1];
// Names the request out now, so a late answer to an older one settles nothing.
int g_RenownBarGrantRequest[MAXPLAYERS + 1];
int g_RenownBarGrantRequestSerial;
// How many of the first grants still go out one by one, after the API refused
// a request: only the grant it refuses is dropped, not the ones with it.
int g_RenownBarGrantSingly[MAXPLAYERS + 1];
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
// stay in SQLite and load with the merc's next join (bars_queue.inc).
void ResetRenownBarsClient(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_RenownBars[client] = -1;
    g_RenownBarGrantCount[client] = 0;
    g_RenownBarGrantSending[client] = 0;
    g_RenownBarGrantSingly[client] = 0;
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

// False when the merc's slots are full.
bool AddRenownBarGrantSlot(int client, RenownBarGrantKind kind, int level, int season, const char[] id)
{
    int count = g_RenownBarGrantCount[client];
    if (count >= RENOWN_BAR_GRANT_MAX)
    {
        return false;
    }
    g_RenownBarGrantKinds[client][count] = kind;
    g_RenownBarGrantLevels[client][count] = level;
    g_RenownBarGrantSeasons[client][count] = season;
    strcopy(g_RenownBarGrantIds[client][count], RENOWN_BAR_GRANT_ID_LENGTH, id);
    g_RenownBarGrantCount[client] = count + 1;
    return true;
}

// Stored first, then in a free slot: a grant without one waits in SQLite.
// False when it could be kept in neither: that grant is not paid.
bool QueueRenownBarGrant(int client, RenownBarGrantKind kind, int level, const char[] id = "")
{
    if (client < 1 || client > MaxClients)
    {
        return false;
    }
    int season = kind == BarGrant_SeasonLevel && g_RenownSeasonKnown ? g_RenownSeasonNumber : -1;
    char steamId[32];
    GetRenownBarGrantSteamId(client, steamId, sizeof(steamId));
    bool stored = StoreRenownBarGrant(steamId, kind, level, season, id);
    if (!AddRenownBarGrantSlot(client, kind, level, season, id) && !stored)
    {
        LogError("Bar grant lost, no room and no database: %s kind %d level %d", steamId, view_as<int>(kind), level);
        return false;
    }
    return true;
}

// One grant per level reached, after from up to to. Returns how many.
int QueueRenownLevelBarGrants(int client, RenownBarGrantKind kind, int from, int to)
{
    int queued = 0;
    // One commit for a jump of many levels.
    if (g_Database != null)
    {
        SQL_FastQuery(g_Database, "BEGIN;");
    }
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
    if (g_Database != null)
    {
        SQL_FastQuery(g_Database, "COMMIT;");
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

// Empties the first count slots (SettleRenownBarGrants deletes the rows).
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
        g_RenownBarGrantSeasons[client][index - count] = g_RenownBarGrantSeasons[client][index];
        strcopy(g_RenownBarGrantIds[client][index - count], RENOWN_BAR_GRANT_ID_LENGTH, g_RenownBarGrantIds[client][index]);
    }
    g_RenownBarGrantCount[client] = total - count;
}

// "+3 Australium bars (level up), 57 total". levels, crystals and found: what
// the answered grants were, so the line says where the bars came from.
void AnnounceRenownBarsPaid(int client, int paid, bool levels, bool crystals, bool found)
{
    if (paid <= 0 || !IsRenownPlayer(client))
    {
        return;
    }
    char amount[48], reason[24];
    FormatRenownBarCount(paid, amount, sizeof(amount));
    reason[0] = '\0';
    if (levels && !crystals && !found)
    {
        strcopy(reason, sizeof(reason), " (level up)");
    }
    else if (crystals && !levels && !found)
    {
        strcopy(reason, sizeof(reason), " from a crystal");
    }
    else if (found && !levels && !crystals)
    {
        strcopy(reason, sizeof(reason), " found");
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
    int count = g_RenownBarGrantSingly[client] > 0 ? 1 : g_RenownBarGrantCount[client];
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
                // Only for a level of another season than the one in force: an
                // older API refuses the field.
                int season = g_RenownBarGrantSeasons[client][index];
                if (season >= 0 && g_RenownSeasonKnown && season != g_RenownSeasonNumber)
                {
                    grant.SetInt("seasonNumber", season);
                }
            }
            case BarGrant_GoldBar, BarGrant_BarBundle:
            {
                WriteRenownFoundBarsGrant(grant, g_RenownBarGrantKinds[client][index], g_RenownBarGrantLevels[client][index], g_RenownBarGrantIds[client][index]);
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
    g_RenownBarGrantRequestSerial = (g_RenownBarGrantRequestSerial + 1) & 0x7FFF;
    g_RenownBarGrantRequest[client] = GetClientUserId(client) | (g_RenownBarGrantRequestSerial << 16);
    request.Post(payload, OnRenownBarGrantResponse, g_RenownBarGrantRequest[client]);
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

public void OnRenownBarGrantResponse(HTTPResponse response, any caller)
{
    // Matched by user ID and request: the slot may hold another merc by now,
    // or the same one with other grants after a map change.
    int client = GetClientOfUserId(caller & 0xFFFF);
    if (client == 0 || g_RenownBarGrantRequest[client] != caller)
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
    if (ShouldRenownKeepBarGrants(status))
    {
        // Busy or no answer: they wait for the next sync.
        RenownTrace("bars", "client=%d grants=%d status=%d kept=1", client, sent, status);
        return;
    }
    char steamId[32];
    GetRenownBarGrantSteamId(client, steamId, sizeof(steamId));
    if (status >= 400)
    {
        if (sent > 1)
        {
            g_RenownBarGrantSingly[client] = sent;
        }
        else
        {
            LogError("The API refused a bar grant (HTTP status %d): %s kind %d level %d id %s", status, steamId, view_as<int>(g_RenownBarGrantKinds[client][0]), g_RenownBarGrantLevels[client][0], g_RenownBarGrantIds[client][0]);
            SettleRenownBarGrants(client, 1, steamId);
        }
        SendRenownBarGrants(client);
        return;
    }
    bool levels = false, crystals = false, found = false, olderMatch = false;
    for (int index = 0; index < sent && index < g_RenownBarGrantCount[client]; index++)
    {
        switch (g_RenownBarGrantKinds[client][index])
        {
            case BarGrant_ChaosCrystal: crystals = true;
            case BarGrant_GoldBar, BarGrant_BarBundle:
            {
                found = true;
                olderMatch = olderMatch || IsRenownFoundBarsFromBefore(g_RenownBarGrantIds[client][index]);
            }
            default: levels = true;
        }
    }
    SettleRenownBarGrants(client, sent, steamId);
    char contentType[64];
    if (IsRenownJsonContent(response, contentType, sizeof(contentType)) && response.Data != null)
    {
        JSONObject data = view_as<JSONObject>(response.Data);
        SetRenownBars(client, ReadRenownJsonInt(data, "bars", -1));
        AnnounceRenownBarsPaid(client, ReadRenownJsonInt(data, "paid", 0), levels, crystals, found);
        NoteRenownBarDropCap(client, data, olderMatch);
    }
    // Grants queued while this one was out, or next in SQLite.
    SendRenownBarGrants(client);
}
#endif
