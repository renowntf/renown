#if defined _RENOWN_PLAYER_CONFIG_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYER_CONFIG_INCLUDED

// One merc's Spell Shards and spell imprints as the API holds them, asked
// for on every periodic sync (Timer_RenownSync).

#if defined _ripext_included_
void RequestRenownPlayerConfig(int client)
{
    if (!IsRenownPlayer(client))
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
    request.Get(OnRenownPlayerConfigResponse, GetClientUserId(client));
}

public void OnRenownPlayerConfigResponse(HTTPResponse response, any userId)
{
    // This answer holds one Steam account's shards and imprints. A client slot
    // can change hands while the request is in flight, so match it to the
    // player by user ID, never by slot.
    int client = GetClientOfUserId(userId);
    if (response.Status != HTTPStatus_OK || client == 0 || !IsRenownPlayer(client))
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    int shards = root.GetInt("spellShards");
    if (shards < 0)
    {
        return;
    }
    SetCookieInt(client, g_CookieSpellShards, shards);

    for (int item = 0; item < RENOWN_MAX_SPELL_SHOP_ITEMS; item++)
    {
        SetCookieInt(client, g_CookieSpellShopOwned[item], 0);
    }
    if (root.HasKey("ownedSpellItems"))
    {
        JSON ownedData = root.Get("ownedSpellItems");
        JSONArray owned = view_as<JSONArray>(ownedData);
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
        }
        delete owned;
    }
    if (root.HasKey("weaponSpells"))
    {
        JSON weaponData = root.Get("weaponSpells");
        JSONObject weapons = view_as<JSONObject>(weaponData);
        if (weapons != null)
        {
            for (int slot = 0; slot < 3; slot++)
            {
                char attribute[64];
                if (weapons.GetString(g_RenownSlotNames[slot], attribute, sizeof(attribute)) && IsRenownShopAttribute(attribute))
                {
                    SetClientCookie(client, g_CookieWeaponSpell[slot], attribute);
                }
                else
                {
                    SetClientCookie(client, g_CookieWeaponSpell[slot], "");
                }
            }
        }
        delete weapons;
    }
    QueueRenownWeaponImprintApplication(client);
}
#endif
