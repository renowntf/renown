// Bans and unbans of staff_sync.sp on their way to the site: one at a time, in
// order, each kept until the site has it (data/staff_sync_pending.json, so a
// restart loses none). Each is in force here from the start. No line in a log
// names an IP address.

#define STAFF_PENDING "data/staff_sync_pending.json"

enum StaffAction
{
    StaffAction_Ban,
    StaffAction_Unban,
    StaffAction_AddIp
}

enum struct StaffCall
{
    StaffAction action;
    char key[64];       // the site counts a ban sent twice once
    char steamId64[24]; // empty for a ban of an IP alone
    char ip[16];        // empty for a ban of an account alone
    int minutes;
    int at;             // GetTime() when it was made
    char reason[256];
    char name[64];
    char by[24];
    bool stac;
}

ArrayList g_Pending; // StaffCall the site has not confirmed
bool g_Sending;      // the first of them is on its way
StaffApiOutage g_CallOutage; // API restarts the sending met (api_outage.inc)
bool g_CallRetryQueued;

static const char g_ActionNames[][] = { "ban", "unban", "add-ip" };

// In force here at once, then sent.
void QueueCall(StaffCall call, int source = 0)
{
    char serverId[64];
    FindStringFallback(g_CvarServerId, "renown_server_id", serverId, sizeof(serverId));
    call.at = GetTime();
    Format(call.key, sizeof(call.key), "%.40s-%d-%04x", serverId, call.at, GetURandomInt() & 0xFFFF);
    if (source > 0 && source <= MaxClients && IsClientInGame(source))
    {
        GetClientAuthId(source, AuthId_SteamID64, call.by, sizeof(call.by));
    }
    ApplyCall(call);
    g_Pending.PushArray(call);
    SavePending();
    SendNext();
}

void SendNext()
{
    char url[256], token[256], serverId[64];
    if (g_Sending || g_Pending.Length == 0
        || !GetEndpoint(url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        return;
    }
    StaffCall call;
    g_Pending.GetArray(0, call);
    StrCat(url, sizeof(url), "/bans");
    JSONObject body = CallToJson(call);
    body.SetString("server", serverId);
    g_Sending = true;
    NewStaffRequest(url, token).Post(body, OnCallSent);
    delete body;
}

public void OnCallSent(HTTPResponse response, any value, const char[] error)
{
    g_Sending = false;
    if (g_Pending.Length == 0)
    {
        return;
    }
    StaffCall call;
    g_Pending.GetArray(0, call);
    bool json;
    int status = GetStaffStatus(response, error, json);
    if (IsStaffApiRestartStatus(status, json))
    {
        // An API restart: kept, and sent again soon.
        int down = NoteStaffApiFailure(g_CallOutage, GetTime());
        if (down > 0)
        {
            LogError("the Renown API was unreachable for %d s (sending an %s); it is kept and sent again until it answers.", down, g_ActionNames[call.action]);
        }
        if (!g_CallRetryQueued)
        {
            g_CallRetryQueued = true;
            CreateTimer(GetStaffApiRetryDelay(g_CallOutage), Timer_SendRetry);
        }
        return;
    }
    NoteStaffApiBack(g_CallOutage, "staff calls");
    // A 404 here is the API's own answer: the restart's is above.
    bool refused = status == 400 || status == 404 || status == 413 || status == 422;
    if (status != 200 && !refused)
    {
        // Tried again with the next sync; in force here meanwhile.
        LogError("Could not send an %s to renown.tf (%s, status %d); trying again with the next sync.",
            g_ActionNames[call.action], error, status);
        return;
    }
    if (refused)
    {
        LogError("renown.tf did not take an %s (status %d); it is dropped.", g_ActionNames[call.action], status);
    }
    g_Pending.Erase(0);
    SavePending();
    if (g_Pending.Length > 0)
    {
        SendNext();
        return;
    }
    // The site's list now has them all; fetch so this server matches.
    g_ETag[0] = '\0';
    Fetch();
}

public Action Timer_SendRetry(Handle timer)
{
    g_CallRetryQueued = false;
    SendNext();
    return Plugin_Stop;
}

JSONObject CallToJson(StaffCall call)
{
    JSONObject body = new JSONObject();
    body.SetString("action", g_ActionNames[call.action]);
    body.SetString("key", call.key);
    body.SetInt("at", call.at);
    if (call.steamId64[0] != '\0')
    {
        body.SetString("steamId64", call.steamId64);
    }
    if (call.ip[0] != '\0')
    {
        body.SetString("ip", call.ip);
    }
    if (call.action == StaffAction_Ban)
    {
        body.SetInt("minutes", call.minutes);
        body.SetString("reason", call.reason);
        body.SetString("name", call.name);
        body.SetBool("stac", call.stac);
    }
    if (IsSteamId64(call.by))
    {
        body.SetString("bySteamId64", call.by);
    }
    return body;
}

void SavePending()
{
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), STAFF_PENDING);
    if (g_Pending.Length == 0)
    {
        if (FileExists(path))
        {
            DeleteFile(path);
        }
        return;
    }
    JSONArray calls = new JSONArray();
    for (int i = 0; i < g_Pending.Length; i++)
    {
        StaffCall call;
        g_Pending.GetArray(i, call);
        JSONObject entry = CallToJson(call);
        calls.Push(entry);
        delete entry;
    }
    if (!calls.ToFile(path))
    {
        LogError("Could not write %s; bans not sent yet are lost on a restart.", path);
    }
    delete calls;
}

void LoadPending()
{
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), STAFF_PENDING);
    if (!FileExists(path))
    {
        return;
    }
    JSONArray calls = JSONArray.FromFile(path);
    if (calls == null)
    {
        return;
    }
    for (int i = 0; i < calls.Length; i++)
    {
        JSONObject entry = view_as<JSONObject>(calls.Get(i));
        StaffCall call;
        char action[16];
        ReadJsonString(entry, "action", action, sizeof(action));
        call.action = StrEqual(action, "ban") ? StaffAction_Ban
            : StrEqual(action, "unban") ? StaffAction_Unban : StaffAction_AddIp;
        ReadJsonString(entry, "key", call.key, sizeof(call.key));
        ReadJsonString(entry, "steamId64", call.steamId64, sizeof(call.steamId64));
        ReadJsonString(entry, "ip", call.ip, sizeof(call.ip));
        ReadJsonString(entry, "reason", call.reason, sizeof(call.reason));
        ReadJsonString(entry, "name", call.name, sizeof(call.name));
        ReadJsonString(entry, "bySteamId64", call.by, sizeof(call.by));
        call.at = entry.HasKey("at") ? entry.GetInt("at") : GetTime();
        call.minutes = entry.HasKey("minutes") ? entry.GetInt("minutes") : 0;
        call.stac = entry.HasKey("stac") && entry.GetBool("stac");
        delete entry;
        g_Pending.PushArray(call);
    }
    delete calls;
}

void ReadJsonString(JSONObject entry, const char[] key, char[] value, int maxlen)
{
    value[0] = '\0';
    if (entry.HasKey(key) && !entry.IsNull(key))
    {
        entry.GetString(key, value, maxlen);
    }
}
