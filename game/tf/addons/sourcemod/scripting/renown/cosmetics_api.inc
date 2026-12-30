#if defined _RENOWN_COSMETICS_API_INCLUDED
    #endinput
#endif
#define _RENOWN_COSMETICS_API_INCLUDED

// Cosmetics: the catalog and looks from the API.
// Included from cosmetics.inc.

// ---------------------------------------------------------------- API

void RenownCosmeticsMapStart()
{
    g_RenownCosmeticsCatalogPending = false;
    RequestRenownCosmeticsCatalog();
}

// From OnClientAuthorized: the Steam ID is known.
void RenownCosmeticsClientAuthorized(int client)
{
    ResetRenownCosmeticsClient(client);
    RequestRenownCosmeticLook(client);
}

// Every sync tick: each merc's look again, and the catalog if the map start
// could not get it.
void RefreshRenownCosmetics()
{
    if (g_RenownCosmeticPaints != null && g_RenownCosmeticPaints.Size == 0 && g_RenownCosmeticTitles.Size == 0)
    {
        RequestRenownCosmeticsCatalog();
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client) && IsClientAuthorized(client))
        {
            RequestRenownCosmeticLook(client);
        }
    }
}

#if defined _ripext_included_
// A public read of {renown_api_url}/api/renown/cosmetics<path>, made like the
// playlist and tentpole reads: no token, short timeouts. Null when REST in
// Pawn is not loaded or renown_api_url is empty.
HTTPRequest NewRenownCosmeticsRequest(const char[] path)
{
    if (GetExtensionFileStatus("rip.ext") != 1)
    {
        return null;
    }
    char base[256];
    if (!GetRenownApiBase(base, sizeof(base)))
    {
        return null;
    }
    char url[384];
    FormatEx(url, sizeof(url), "%s/api/renown/cosmetics%s", base, path);
    return NewRenownJsonRequest(url);
}
#endif

void RequestRenownCosmeticsCatalog()
{
#if defined _ripext_included_
    if (g_RenownCosmeticsCatalogPending)
    {
        return;
    }
    HTTPRequest request = NewRenownCosmeticsRequest("");
    if (request == null)
    {
        return;
    }
    g_RenownCosmeticsCatalogPending = true;
    request.Get(OnRenownCosmeticsCatalogResponse, 0);
#endif
}

void RequestRenownCosmeticLook(int client)
{
#if defined _ripext_included_
    char steamId[32];
    if (client < 1 || client > MaxClients || !IsClientConnected(client) || IsFakeClient(client)
        || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }
    char path[64];
    FormatEx(path, sizeof(path), "/player/%s", steamId);
    HTTPRequest request = NewRenownCosmeticsRequest(path);
    if (request == null)
    {
        return;
    }
    if (g_RenownCosmeticPaints != null && g_RenownCosmeticPaints.Size == 0 && g_RenownCosmeticTitles.Size == 0)
    {
        RequestRenownCosmeticsCatalog();
    }
    g_RenownLookAskedAt[client] = GetEngineTime();
    request.Get(OnRenownCosmeticLookResponse, GetClientUserId(client));
#endif
}

#if defined _ripext_included_
// Reads one string field when it is there and not null.
bool GetRenownCosmeticJsonString(JSONObject source, const char[] key, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    if (!HasRenownJsonValue(source, key))
    {
        return false;
    }
    return source.GetString(key, buffer, maxlen);
}

public void OnRenownCosmeticsCatalogResponse(HTTPResponse response, any value)
{
    g_RenownCosmeticsCatalogPending = false;
    if (response.Status != HTTPStatus_OK || response.Data == null)
    {
        // The cache from the last map stays.
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (!HasRenownJsonValue(root, "items"))
    {
        return;
    }
    JSONArray items = view_as<JSONArray>(root.Get("items"));
    g_RenownCosmeticPaints.Clear();
    g_RenownCosmeticPaints2.Clear();
    g_RenownCosmeticTitles.Clear();
    char id[RENOWN_COSMETIC_ID_LENGTH], kind[24], text[RENOWN_COSMETIC_TITLE_LENGTH], quality[24], paint[8], entry[RENOWN_COSMETIC_TITLE_LENGTH + 8];
    for (int index = 0; index < items.Length; index++)
    {
        if (items.IsNull(index))
        {
            continue;
        }
        JSONObject item = view_as<JSONObject>(items.Get(index));
        if (GetRenownCosmeticJsonString(item, "id", id, sizeof(id)) && GetRenownCosmeticJsonString(item, "kind", kind, sizeof(kind)))
        {
            if (StrEqual(kind, "paint"))
            {
                if (GetRenownCosmeticJsonString(item, "color", text, sizeof(text)) && ParseRenownCosmeticPaint(text, paint, sizeof(paint)))
                {
                    g_RenownCosmeticPaints.SetString(id, paint);
                    // A two-colour paint. An API without the field has none.
                    if (!StrEqual(paint, "team") && GetRenownCosmeticJsonString(item, "color2", text, sizeof(text))
                        && ParseRenownCosmeticPaint(text, paint, sizeof(paint)) && !StrEqual(paint, "team"))
                    {
                        g_RenownCosmeticPaints2.SetString(id, paint);
                    }
                }
            }
            else if (StrEqual(kind, "title"))
            {
                if (GetRenownCosmeticJsonString(item, "name", text, sizeof(text)))
                {
                    StripRenownCosmeticControls(text);
                    GetRenownCosmeticJsonString(item, "quality", quality, sizeof(quality));
                    GetRenownCosmeticQualityColor(quality, entry, sizeof(entry));
                    StrCat(entry, sizeof(entry), text);
                    if (text[0] != '\0')
                    {
                        g_RenownCosmeticTitles.SetString(id, entry);
                    }
                }
            }
        }
        delete item;
    }
    delete items;
}

public void OnRenownCosmeticLookResponse(HTTPResponse response, any userId)
{
    // Matched by user ID: the slot can change hands while this is in flight.
    int client = GetClientOfUserId(userId);
    if (client == 0)
    {
        return;
    }
    if (response.Status == HTTPStatus_NotFound)
    {
        ResetRenownCosmeticsClient(client);
        // Takes off any weapon look the merc wore.
        DressRenownWeaponLooks(client);
        return;
    }
    if (response.Status != HTTPStatus_OK || response.Data == null)
    {
        // The API is away: keep what was known (nothing, on join).
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    char steamId[32], answered[32];
    if (GetRenownCosmeticJsonString(root, "steamId", answered, sizeof(answered))
        && GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true) && !StrEqual(steamId, answered))
    {
        return;
    }
    ResetRenownCosmeticsClient(client);
    // The sheen and Australium weapons (weapon_looks.inc).
    ReadRenownWeaponLooks(client, root);
    if (!HasRenownJsonValue(root, "equipped"))
    {
        return;
    }
    JSONObject equipped = view_as<JSONObject>(root.Get("equipped"));
    GetRenownCosmeticJsonString(equipped, "paint", g_RenownCosmeticPaintId[client], sizeof(g_RenownCosmeticPaintId[]));
    GetRenownCosmeticJsonString(equipped, "title", g_RenownCosmeticTitleId[client], sizeof(g_RenownCosmeticTitleId[]));
    GetRenownCosmeticJsonString(equipped, "titleText", g_RenownCosmeticTitleText[client], sizeof(g_RenownCosmeticTitleText[]));
    StripRenownCosmeticControls(g_RenownCosmeticTitleText[client]);
    delete equipped;
}
#endif
