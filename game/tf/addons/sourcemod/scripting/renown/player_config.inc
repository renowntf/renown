#if defined _RENOWN_PLAYER_CONFIG_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYER_CONFIG_INCLUDED

// One merc's Australium bars and owned spells and imprints as the API holds
// them, asked for once their saved state loads (database.inc) and on every
// periodic sync (Timer_RenownSync).
//
// The answer only adds: what the merc owns here is merged with what the API
// says, never cleared. The old spell balance (the renown_spell_shards
// cookie) is sent along and never written; the API turns it into bars once,
// and the merc is told that once (the renown_bars_converted cookie).

#if defined _ripext_included_
void RequestRenownPlayerConfig(int client)
{
    // Not IsRenownPlayer: it runs as the merc joins, before they pick a team.
    if (!IsRenownMercInServer(client) || IsFakeClient(client) || !AreClientCookiesCached(client))
    {
        return;
    }
    char url[256], token[256], serverId[64], steamId[32];
    if (!GetRenownServerEndpoint("/player-config", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    HTTPRequest request = NewRenownServerRequest(url, token, false);
    request.AppendQueryParam("serverId", "%s", serverId);
    request.AppendQueryParam("steamId", "%s", steamId);
    request.AppendQueryParam("currency", "bars");
    request.AppendQueryParam("shards", "%d", ClampRenownOldBalance(GetCookieInt(client, g_CookieSpellShards)));
    request.Get(OnRenownPlayerConfigResponse, GetClientUserId(client));
}

public void OnRenownPlayerConfigResponse(HTTPResponse response, any userId)
{
    // This answer holds one Steam account's bars and spells. A client slot
    // can change hands while the request is in flight, so match it to the
    // player by user ID, never by slot.
    int client = GetClientOfUserId(userId);
    if (response.Status != HTTPStatus_OK || client == 0 || !IsRenownMercInServer(client) || !AreClientCookiesCached(client))
    {
        return;
    }
    char contentType[64];
    if (!IsRenownJsonContent(response, contentType, sizeof(contentType)))
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (root == null)
    {
        return;
    }
    // null keeps the last balance.
    SetRenownBars(client, ReadRenownJsonInt(root, "bars", -1));
    SetRenownBarDropsPaid(ReadRenownJsonBool(root, "barDrops"));

    JSONArray owned = GetRenownJsonList(root, "ownedSpellItems");
    if (owned != null)
    {
        for (int index = 0; index < owned.Length; index++)
        {
            char itemId[64];
            if (owned.GetString(index, itemId, sizeof(itemId)))
            {
                int item = FindRenownShopItem(itemId);
                if (item >= 0)
                {
                    SetCookieInt(client, g_CookieSpellShopOwned[item], 1);
                }
            }
        }
        delete owned;
    }
    // Spells to cast, by shop id (the shop's first rows are the spells) or by
    // spell id. A count already above 1 is kept.
    JSONArray spells = GetRenownJsonList(root, "ownedSpells");
    if (spells != null)
    {
        for (int index = 0; index < spells.Length; index++)
        {
            char itemId[64];
            if (spells.GetString(index, itemId, sizeof(itemId)))
            {
                int spell = FindRenownShopItem(itemId);
                if (!IsRenownSpellShopRow(spell))
                {
                    spell = FindRenownSpell(itemId);
                }
                if (IsRenownSpellShopRow(spell) && GetCookieInt(client, g_CookieSpellTokens[spell]) < 1)
                {
                    SetCookieInt(client, g_CookieSpellTokens[spell], 1);
                }
            }
        }
        delete spells;
    }

    JSONObject conversion = GetRenownJsonObject(root, "conversion");
    if (conversion != null)
    {
        int oldBalance = ReadRenownJsonInt(conversion, "shards", 0);
        int bars = ReadRenownJsonInt(conversion, "bars", 0);
        delete conversion;
        if (ShouldRenownTellBarConversion(oldBalance, GetCookieInt(client, g_CookieBarsConverted) != 0))
        {
            SetCookieInt(client, g_CookieBarsConverted, 1);
            TellRenownBarConversion(client, oldBalance, bars);
        }
    }
}
#endif
