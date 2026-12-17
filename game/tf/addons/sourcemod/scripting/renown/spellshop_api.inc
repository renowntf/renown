#if defined _RENOWN_SPELLSHOP_API_INCLUDED
    #endinput
#endif
#define _RENOWN_SPELLSHOP_API_INCLUDED

// The spell shop's purchases through the API (POST /spell-shop/server-purchase):
// one at a time per merc, the answer applied and told to them.
// Included from spellshop.inc.

// slot -1 is a spell for the spell book.
RenownShopPurchaseResult SendRenownShopPurchase(int client, int item, int slot, bool fromMenu)
{
    if (g_RenownShopPending[client])
    {
        return ShopPurchase_Busy;
    }
#if defined _ripext_included_
    // The self-test's stand-in mercs are bots: they never reach the API.
    if (IsFakeClient(client))
    {
        return ShopPurchase_Closed;
    }
    char url[256], token[256], serverId[64], steamId[32];
    if (!GetRenownServerEndpoint("/spell-shop/server-purchase", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)) || serverId[0] == '\0'
        || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return ShopPurchase_Closed;
    }
    JSONObject payload = new JSONObject();
    payload.SetString("serverId", serverId);
    payload.SetString("steamId", steamId);
    payload.SetString("itemId", g_RenownShopIds[item]);
    payload.SetString("kind", slot == -1 ? "spell" : "imprint");
    HTTPRequest request = NewRenownServerRequest(url, token);
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    request.Post(payload, OnRenownShopPurchaseResponse, GetClientUserId(client));
    delete payload;
    g_RenownShopPending[client] = true;
    g_RenownShopPendingItem[client] = item;
    g_RenownShopPendingSlot[client] = slot;
    g_RenownShopPendingMenu[client] = fromMenu;
    return ShopPurchase_Sent;
#else
    return ShopPurchase_Closed;
#endif
}

#if defined _ripext_included_
public void OnRenownShopPurchaseResponse(HTTPResponse response, any userId)
{
    // Matched by user ID: the slot may hold another merc by now.
    int client = GetClientOfUserId(userId);
    if (client == 0 || !g_RenownShopPending[client])
    {
        return;
    }
    int item = g_RenownShopPendingItem[client];
    int slot = g_RenownShopPendingSlot[client];
    bool fromMenu = g_RenownShopPendingMenu[client];
    g_RenownShopPending[client] = false;
    if (item < 0 || item >= RENOWN_MAX_SPELL_SHOP_ITEMS)
    {
        return;
    }
    int status = view_as<int>(response.Status);
    bool poor = false, charged = true;
    char contentType[64];
    if (status != 0 && IsRenownJsonContent(response, contentType, sizeof(contentType)) && response.Data != null)
    {
        JSONObject data = view_as<JSONObject>(response.Data);
        // The balance after the purchase, or the one that was short.
        if (status == 200 || status == 409)
        {
            SetRenownBars(client, ReadRenownJsonInt(data, "bars", -1));
        }
        char reason[32];
        poor = status == 409 && ReadRenownJsonString(data, "reason", reason, sizeof(reason)) && StrEqual(reason, "poor");
        if (HasRenownJsonValue(data, "charged"))
        {
            charged = ReadRenownJsonBool(data, "charged");
        }
    }
    RenownShopPurchaseResult result = RenownShopResultForStatus(status, poor);
    RenownTrace("shop", "client=%d item=%s slot=%d status=%d bars=%d", client, g_RenownShopIds[item], slot, status, GetRenownBars(client));
    if (slot == -1)
    {
        if (result == ShopPurchase_Ok)
        {
            ApplyRenownBoughtSpell(client, item);
        }
        SendRenownSpellPurchaseResult(client, false, result, item, charged);
    }
    else
    {
        if (result == ShopPurchase_Ok)
        {
            ApplyRenownBoughtImprint(client, item, slot);
        }
        SendRenownPurchaseResult(client, false, result, item, slot, charged);
    }
    // The menu the purchase came from, unless another one is open now.
    if (fromMenu && IsRenownPlayer(client) && GetClientMenu(client) == MenuSource_None)
    {
        if (slot == -1)
        {
            ShowRenownSpellsMenu(client, 0);
        }
        else
        {
            ShowRenownArmoryMenu(client, 0);
        }
    }
}
#endif
