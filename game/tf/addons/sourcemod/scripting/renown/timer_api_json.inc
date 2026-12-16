// Timed missions: web API request setup, failures and JSON readers.
// Included from timer.inc inside its #if defined _ripext_included_ block.

HTTPRequest NewRenownTimerRequest(const char[] endpoint)
{
    if (!IsRenownTimerApiReady())
    {
        return null;
    }
    char url[384], token[256];
    if (!BuildRenownTimerUrl(endpoint, url, sizeof(url)))
    {
        return null;
    }
    GetConVarString(g_CvarSyncToken, token, sizeof(token));
    return NewRenownJsonRequest(url, token);
}

// The answer as a JSON object, or null when it is not JSON. Reading Data
// from a body that is not JSON raises a native error, so a proxy's HTML
// error page is turned away by its content type first.
JSONObject ReadRenownTimerJson(HTTPResponse response)
{
    if (response.Status == HTTPStatus_Invalid)
    {
        return null;
    }
    char contentType[96];
    if (!IsRenownJsonContent(response, contentType, sizeof(contentType)))
    {
        return null;
    }
    return view_as<JSONObject>(response.Data);
}

// Why a request did not work, in a few words for chat and the log.
void DescribeRenownTimerFailure(HTTPResponse response, const char[] error, char[] buffer, int maxlen)
{
    if (response.Status == HTTPStatus_Invalid)
    {
        strcopy(buffer, maxlen, error[0] != '\0' ? error : "no answer from the API");
        return;
    }
    char message[160];
    message[0] = '\0';
    JSONObject root = ReadRenownTimerJson(response);
    if (root != null && !ReadRenownJsonString(root, "error", message, sizeof(message)))
    {
        ReadRenownJsonString(root, "message", message, sizeof(message));
    }
    if (message[0] != '\0')
    {
        FormatEx(buffer, maxlen, "%s (HTTP %d)", message, view_as<int>(response.Status));
    }
    else
    {
        FormatEx(buffer, maxlen, "HTTP %d", view_as<int>(response.Status));
    }
}

void LogRenownTimerFailure(const char[] what, const char[] reason)
{
    int now = GetTime();
    if (now - g_TimerLoggedAt < RENOWN_TIMER_LOG_SECONDS)
    {
        return;
    }
    g_TimerLoggedAt = now;
    LogError("Renown timer %s failed: %s", what, reason);
}

int ReadRenownTimerSplits(JSONObject json, const char[] key, int[] splits, int maxCount)
{
    if (!HasRenownJsonValue(json, key))
    {
        return 0;
    }
    JSONArray array = view_as<JSONArray>(json.Get(key));
    if (array == null)
    {
        return 0;
    }
    int count = array.Length;
    if (count > maxCount)
    {
        count = maxCount;
    }
    for (int index = 0; index < count; index++)
    {
        splits[index] = array.GetInt(index);
    }
    delete array;
    return count;
}

// A record or season record of a compare answer: time, holder and splits.
void ReadRenownTimerCompareRecord(JSONObject root, const char[] key, int &timeMs, char[] name, int nameLength, int[] splits, int &splitCount)
{
    timeMs = -1;
    splitCount = 0;
    name[0] = '\0';
    if (!HasRenownJsonValue(root, key))
    {
        return;
    }
    JSONObject record = view_as<JSONObject>(root.Get(key));
    if (record == null)
    {
        return;
    }
    timeMs = ReadRenownJsonInt(record, "timeMs", -1);
    ReadRenownJsonString(record, "displayName", name, nameLength);
    if (name[0] != '\0')
    {
        char steamId[24];
        ReadRenownJsonString(record, "steamId", steamId, sizeof(steamId));
        FixRenownApiName(name, nameLength, steamId);
    }
    splitCount = ReadRenownTimerSplits(record, "splitsMs", splits, RENOWN_TIMER_MAX_SPLITS);
    delete record;
}

// One merc of a compare answer, in the cached layout. False without a steamId.
bool ReadRenownTimerCompareMerc(JSONObject merc, char[] steamId, int steamIdLength, int data[RENOWN_TIMER_MERC_SLOTS])
{
    if (!ReadRenownJsonString(merc, "steamId", steamId, steamIdLength))
    {
        return false;
    }
    data[RENOWN_TIMER_MERC_PB] = ReadRenownJsonInt(merc, "personalBestMs", -1);
    data[RENOWN_TIMER_MERC_SEASON] = ReadRenownJsonInt(merc, "seasonBestMs", -1);
    data[RENOWN_TIMER_MERC_PLACE] = ReadRenownJsonInt(merc, "place", -1);
    int splits[RENOWN_TIMER_MAX_SPLITS];
    int count = ReadRenownTimerSplits(merc, "personalBestSplitsMs", splits, RENOWN_TIMER_MAX_SPLITS);
    data[RENOWN_TIMER_MERC_COUNT] = count;
    for (int index = 0; index < count; index++)
    {
        data[RENOWN_TIMER_MERC_SPLITS + index] = splits[index];
    }
    return true;
}
