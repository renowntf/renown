#if defined _RENOWN_LOADOUT_INCLUDED
    #endinput
#endif
#define _RENOWN_LOADOUT_INCLUDED

// What a merc wears, reported to the API so the site can dress the merc
// without asking Steam. On post_inventory_application the plugin reads the
// weapons and wearables of the class being played and posts them to
// /api/renown/server-loadout, which stores that one class with source "game".
//
// Each item carries its definition index, its loadout position for the class
// (tf_econ_data), its quality and, when tf2attributes can read them, its
// paint, unusual effect, killstreak, sheen, australium flag, style override
// and custom name. Without tf_econ_data nothing is reported: a guessed
// position would dress the wrong slot. Bots and other fake clients are
// skipped.
//
// A class is posted at most once a minute per player, and only when its set
// changed since the last post. A change inside the minute waits and is sent
// once the minute is over, so the newest set still arrives.

/** Natives this module calls that their plugins do not mark optional. */
void MarkRenownLoadoutNativesOptional()
{
    MarkNativeAsOptional("TF2Econ_GetItemLoadoutSlot");
    MarkNativeAsOptional("TF2Attrib_HookValueString");
}

#if defined _ripext_included_ && defined __tf_econ_data_included

#define RENOWN_LOADOUT_INTERVAL 60
#define RENOWN_LOADOUT_FORGET_AFTER 3600
#define RENOWN_LOADOUT_FLUSH_PERIOD 5.0
#define RENOWN_LOADOUT_READ_DELAY 0.2
#define RENOWN_LOADOUT_POSITIONS 9
#define RENOWN_LOADOUT_FIRST_COSMETIC 6
#define RENOWN_LOADOUT_KEY 48
#define RENOWN_LOADOUT_MAX_SOC_ATTRIBUTES 16

// TF2 attribute definition indexes, the same ones Steam's backpack lists.
// All of them are stored as floats.
#define RENOWN_ATTR_EFFECT 134
#define RENOWN_ATTR_PAINT 142
#define RENOWN_ATTR_PAINT_BLU 261
#define RENOWN_ATTR_STYLE_OVERRIDE 542
#define RENOWN_ATTR_SHEEN 2014
#define RENOWN_ATTR_KILLSTREAK 2025
#define RENOWN_ATTR_AUSTRALIUM 2027

// Worn positions in the API's order. The last three are the cosmetics.
char g_RenownLoadoutPositions[RENOWN_LOADOUT_POSITIONS][] =
{
    "primary",
    "secondary",
    "melee",
    "pda",
    "pda2",
    "building",
    "head",
    "misc",
    "misc2",
};

// The API's class ids, by TFClassType.
char g_RenownLoadoutClassIds[10][] =
{
    "",
    "scout",
    "sniper",
    "soldier",
    "demoman",
    "medic",
    "heavy",
    "pyro",
    "spy",
    "engineer",
};

// "steamId:class" -> { hash of the last posted items, time of that post }.
StringMap g_RenownLoadoutPosted;
// "steamId:class" -> the JSONObject report waiting for its minute.
StringMap g_RenownLoadoutPending;

void InitRenownLoadoutReports()
{
    g_RenownLoadoutPosted = new StringMap();
    g_RenownLoadoutPending = new StringMap();
    if (!HookEventEx("post_inventory_application", Event_RenownInventoryApplied, EventHookMode_Post))
    {
        LogError("Renown could not hook post_inventory_application; loadouts will not be reported");
        return;
    }
    CreateTimer(RENOWN_LOADOUT_FLUSH_PERIOD, Timer_RenownLoadoutFlush, _, TIMER_REPEAT);
}

bool IsRenownLoadoutReporter(int client)
{
    return IsRenownPlayer(client) && GetClientTeam(client) >= view_as<int>(TFTeam_Red);
}

public void Event_RenownInventoryApplied(Event event, const char[] name, bool dontBroadcast)
{
    int userId = event.GetInt("userid");
    if (IsRenownLoadoutReporter(GetClientOfUserId(userId)))
    {
        // The wearables of the new loadout are attached just after the event.
        CreateTimer(RENOWN_LOADOUT_READ_DELAY, Timer_RenownReadLoadout, userId, TIMER_FLAG_NO_MAPCHANGE);
    }
}

public Action Timer_RenownReadLoadout(Handle timer, int userId)
{
    ReadRenownLoadout(GetClientOfUserId(userId));
    return Plugin_Stop;
}

/** The API position for a TF2 loadout slot, or -1 for a slot that is not worn. */
int RenownLoadoutPositionForSlot(int slot)
{
    switch (slot)
    {
        case 0: return 0;
        case 1: return 1;
        case 2: return 2;
        case 5: return 3;
        case 6: return 4;
        case 4: return 5;
        case 7: return 6;
        case 8: return 7;
        case 10: return 8;
    }
    return -1;
}

/**
 * Takes a free position for an item. A cosmetic whose own position is taken
 * moves to the next free cosmetic position, as TF2 lets any cosmetic sit in
 * any of the three. Returns -1 when nothing is free.
 */
int ClaimRenownLoadoutPosition(int position, bool[] taken)
{
    if (position < 0)
    {
        return -1;
    }
    if (!taken[position])
    {
        taken[position] = true;
        return position;
    }
    if (position < RENOWN_LOADOUT_FIRST_COSMETIC)
    {
        return -1;
    }
    for (int cosmetic = RENOWN_LOADOUT_FIRST_COSMETIC; cosmetic < RENOWN_LOADOUT_POSITIONS; cosmetic++)
    {
        if (!taken[cosmetic])
        {
            taken[cosmetic] = true;
            return cosmetic;
        }
    }
    return -1;
}

void ReadRenownLoadout(int client)
{
    if (!IsRenownLoadoutReporter(client) || GetFeatureStatus(FeatureType_Native, "TF2Econ_GetItemLoadoutSlot") != FeatureStatus_Available)
    {
        return;
    }
    TFClassType playerClass = TF2_GetPlayerClass(client);
    char steamId[32];
    if (playerClass == TFClass_Unknown || !GetClientAuthId(client, AuthId_SteamID64, steamId, sizeof(steamId), true))
    {
        return;
    }

    JSONObject worn[RENOWN_LOADOUT_POSITIONS];
    bool taken[RENOWN_LOADOUT_POSITIONS];
    // Weapons first, so the extra wearable some weapons carry never takes
    // the weapon's own position.
    int weaponCount = GetEntPropArraySize(client, Prop_Send, "m_hMyWeapons");
    for (int index = 0; index < weaponCount; index++)
    {
        int weapon = GetEntPropEnt(client, Prop_Send, "m_hMyWeapons", index);
        if (weapon > MaxClients && IsValidEntity(weapon))
        {
            AddRenownWornItem(weapon, playerClass, worn, taken);
        }
    }
    int wearable = -1;
    while ((wearable = FindEntityByClassname(wearable, "tf_wearable*")) != -1)
    {
        if (GetEntPropEnt(wearable, Prop_Send, "m_hOwnerEntity") == client)
        {
            AddRenownWornItem(wearable, playerClass, worn, taken);
        }
    }

    // Always in position order, so the same set always hashes the same.
    JSONArray items = new JSONArray();
    for (int position = 0; position < RENOWN_LOADOUT_POSITIONS; position++)
    {
        if (worn[position] != null)
        {
            items.Push(worn[position]);
            delete worn[position];
        }
    }
    QueueRenownLoadoutReport(steamId, playerClass, items);
    delete items;
}

void AddRenownWornItem(int entity, TFClassType playerClass, JSONObject[] worn, bool[] taken)
{
    if (!HasEntProp(entity, Prop_Send, "m_iItemDefinitionIndex"))
    {
        return;
    }
    // A disguised Spy wears the items of the merc he copies; they are not his.
    if (HasEntProp(entity, Prop_Send, "m_bDisguiseWearable") && GetEntProp(entity, Prop_Send, "m_bDisguiseWearable") != 0)
    {
        return;
    }
    int defindex = GetEntProp(entity, Prop_Send, "m_iItemDefinitionIndex");
    if (defindex < 0 || defindex > 65535)
    {
        return;
    }
    int position = ClaimRenownLoadoutPosition(RenownLoadoutPositionForSlot(TF2Econ_GetItemLoadoutSlot(defindex, playerClass)), taken);
    if (position < 0)
    {
        return;
    }
    int quality = HasEntProp(entity, Prop_Send, "m_iEntityQuality") ? GetEntProp(entity, Prop_Send, "m_iEntityQuality") : 6;
    JSONObject item = new JSONObject();
    item.SetInt("defindex", defindex);
    item.SetString("position", g_RenownLoadoutPositions[position]);
    item.SetInt("quality", quality >= 0 && quality <= 255 ? quality : 6);
#if defined _tf2attributes_included
    AddRenownWornItemAttributes(entity, item);
#endif
    worn[position] = item;
}

#if defined _tf2attributes_included
void AddRenownWornItemAttributes(int entity, JSONObject item)
{
    if (GetFeatureStatus(FeatureType_Native, "TF2Attrib_HookValueString") == FeatureStatus_Available)
    {
        // TF2 allows 40 characters, at most 160 bytes of UTF-8.
        char customName[192];
        TF2Attrib_HookValueString("", "custom_name_attr", entity, customName, sizeof(customName));
        TrimString(customName);
        if (customName[0] != '\0')
        {
            item.SetString("customName", customName);
        }
    }
    if (GetFeatureStatus(FeatureType_Native, "TF2Attrib_GetSOCAttribs") != FeatureStatus_Available)
    {
        return;
    }
    // Paints, effects and killstreaks live on the backpack item (its SOC
    // attributes); a plugin may also have set one on the entity.
    int ids[RENOWN_LOADOUT_MAX_SOC_ATTRIBUTES];
    float values[RENOWN_LOADOUT_MAX_SOC_ATTRIBUTES];
    int count = TF2Attrib_GetSOCAttribs(entity, ids, values, sizeof(ids));
    if (count > sizeof(ids))
    {
        count = sizeof(ids);
    }
    float value;
    if (FindRenownItemAttribute(entity, RENOWN_ATTR_PAINT, ids, values, count, value) && value > 1.0 && value <= 16777215.0)
    {
        int paint = RoundFloat(value);
        item.SetInt("paint", paint);
        if (FindRenownItemAttribute(entity, RENOWN_ATTR_PAINT_BLU, ids, values, count, value) && value > 1.0 && value <= 16777215.0 && RoundFloat(value) != paint)
        {
            item.SetInt("paintBlu", RoundFloat(value));
        }
    }
    if (FindRenownItemAttribute(entity, RENOWN_ATTR_EFFECT, ids, values, count, value) && value >= 1.0 && value <= 65535.0)
    {
        item.SetInt("effect", RoundFloat(value));
    }
    if (FindRenownItemAttribute(entity, RENOWN_ATTR_KILLSTREAK, ids, values, count, value) && value >= 1.0 && value <= 3.0)
    {
        item.SetInt("killstreak", RoundFloat(value));
        if (FindRenownItemAttribute(entity, RENOWN_ATTR_SHEEN, ids, values, count, value) && value >= 1.0 && value <= 255.0)
        {
            item.SetInt("sheen", RoundFloat(value));
        }
    }
    if (FindRenownItemAttribute(entity, RENOWN_ATTR_AUSTRALIUM, ids, values, count, value) && value > 0.0)
    {
        item.SetBool("australium", true);
    }
    // TF2 keeps the style a player picked outside the attribute list, so only
    // a style override is seen here.
    if (FindRenownItemAttribute(entity, RENOWN_ATTR_STYLE_OVERRIDE, ids, values, count, value) && value >= 1.0 && value <= 255.0)
    {
        item.SetInt("style", RoundFloat(value));
    }
}

bool FindRenownItemAttribute(int entity, int attribute, const int[] ids, const float[] values, int count, float &value)
{
    for (int index = 0; index < count; index++)
    {
        if (ids[index] == attribute)
        {
            value = values[index];
            return true;
        }
    }
    Address address = TF2Attrib_GetByDefIndex(entity, attribute);
    if (address == Address_Null)
    {
        return false;
    }
    value = TF2Attrib_GetValue(address);
    return true;
}
#endif

/** FNV-1a over the items' JSON: equal sets give equal hashes, never 0. */
int HashRenownLoadoutItems(JSON items)
{
    static char text[4096];
    items.ToString(text, sizeof(text));
    int hash = 0x811C9DC5;
    for (int index = 0; text[index] != '\0'; index++)
    {
        hash = (hash ^ (text[index] & 0xFF)) * 0x01000193;
    }
    return hash == 0 ? 1 : hash;
}

void DropRenownLoadoutPending(const char[] key)
{
    JSONObject waiting;
    if (g_RenownLoadoutPending.GetValue(key, waiting))
    {
        g_RenownLoadoutPending.Remove(key);
        delete waiting;
    }
}

void QueueRenownLoadoutReport(const char[] steamId, TFClassType playerClass, JSONArray items)
{
    char key[RENOWN_LOADOUT_KEY];
    FormatEx(key, sizeof(key), "%s:%d", steamId, view_as<int>(playerClass));
    int posted[2];
    bool known = g_RenownLoadoutPosted.GetArray(key, posted, sizeof(posted));
    // The set the API already has: send nothing, and drop a change that
    // was waiting, since the merc went back on it.
    DropRenownLoadoutPending(key);
    if (known && posted[0] == HashRenownLoadoutItems(items))
    {
        return;
    }
    JSONObject report = new JSONObject();
    report.SetString("steamId", steamId);
    report.SetString("classId", g_RenownLoadoutClassIds[view_as<int>(playerClass)]);
    report.Set("items", items);
    if (known && GetTime() - posted[1] < RENOWN_LOADOUT_INTERVAL)
    {
        g_RenownLoadoutPending.SetValue(key, report);
        return;
    }
    SendRenownLoadoutReport(key, report);
}

/** Posts a report and closes its handle. */
void SendRenownLoadoutReport(const char[] key, JSONObject report)
{
    char url[256], token[256], serverId[64];
    GetConVarString(g_CvarSyncUrl, url, sizeof(url));
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    GetConVarString(g_CvarServerId, serverId, sizeof(serverId));
    if (url[0] == '\0' || token[0] == '\0' || serverId[0] == '\0')
    {
        delete report;
        return;
    }
    ReplaceString(url, sizeof(url), "/server-sync", "/server-loadout", false);
    report.SetString("serverId", serverId);

    JSON items = report.Get("items");
    int posted[2];
    posted[0] = HashRenownLoadoutItems(items);
    posted[1] = GetTime();
    delete items;
    g_RenownLoadoutPosted.SetArray(key, posted, sizeof(posted));

    DataPack pack = new DataPack();
    pack.WriteString(key);
    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Authorization", "Bearer %s", token);
    request.SetHeader("Content-Type", "application/json");
    request.Post(report, OnRenownLoadoutResponse, pack);
    delete report;
}

public void OnRenownLoadoutResponse(HTTPResponse response, any value)
{
    DataPack pack = view_as<DataPack>(value);
    pack.Reset();
    char key[RENOWN_LOADOUT_KEY];
    pack.ReadString(key, sizeof(key));
    delete pack;
    if (response.Status >= HTTPStatus_OK && response.Status < HTTPStatus_MultipleChoices)
    {
        return;
    }
    // The set did not arrive. Forget its hash, so the next read of the class
    // sends it again once the minute is over. The key holds a SteamID, so it
    // stays out of the log.
    int posted[2];
    if (g_RenownLoadoutPosted.GetArray(key, posted, sizeof(posted)))
    {
        posted[0] = 0;
        g_RenownLoadoutPosted.SetArray(key, posted, sizeof(posted));
    }
    LogError("Renown loadout report failed with HTTP status %d", response.Status);
}

public Action Timer_RenownLoadoutFlush(Handle timer)
{
    int now = GetTime();
    char key[RENOWN_LOADOUT_KEY];
    int posted[2];

    StringMapSnapshot pending = g_RenownLoadoutPending.Snapshot();
    for (int index = 0; index < pending.Length; index++)
    {
        pending.GetKey(index, key, sizeof(key));
        if (g_RenownLoadoutPosted.GetArray(key, posted, sizeof(posted)) && now - posted[1] < RENOWN_LOADOUT_INTERVAL)
        {
            continue;
        }
        JSONObject report;
        if (g_RenownLoadoutPending.GetValue(key, report))
        {
            g_RenownLoadoutPending.Remove(key);
            SendRenownLoadoutReport(key, report);
        }
    }
    delete pending;

    // An hour after its post, a class with nothing waiting is forgotten, so
    // the map stays as small as the players seen in the last hour.
    StringMapSnapshot known = g_RenownLoadoutPosted.Snapshot();
    for (int index = 0; index < known.Length; index++)
    {
        known.GetKey(index, key, sizeof(key));
        JSONObject waiting;
        if (g_RenownLoadoutPosted.GetArray(key, posted, sizeof(posted)) && now - posted[1] >= RENOWN_LOADOUT_FORGET_AFTER && !g_RenownLoadoutPending.GetValue(key, waiting))
        {
            g_RenownLoadoutPosted.Remove(key);
        }
    }
    delete known;
    return Plugin_Continue;
}

#else

void InitRenownLoadoutReports()
{
    // Reporting needs REST in Pawn and tf_econ_data at compile time.
}

#endif
