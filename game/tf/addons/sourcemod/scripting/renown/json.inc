#if defined _RENOWN_JSON_INCLUDED
    #endinput
#endif
#define _RENOWN_JSON_INCLUDED

// Shared readers for the API's JSON answers (REST in Pawn). Included once
// from renown.sp, right after common.inc.
//
//   Get...  reads a key as REST in Pawn gives it, with a fallback when the
//           key is missing (the plain "HasKey ? GetInt : 0" every answer
//           handler used to spell out).
//   Read... is lenient: a missing or null key gives the fallback, numbers are
//           read as integer or real, strings are trimmed.

#if defined _ripext_included_
// False when the answer says it is not JSON. Reading Data from a body that
// is not JSON raises a native error, so a proxy's HTML error page is turned
// away by its content type first. contentType holds the header for a log.
bool IsRenownJsonContent(HTTPResponse response, char[] contentType, int maxlen)
{
    if ((response.GetHeader("Content-Type", contentType, maxlen) || response.GetHeader("content-type", contentType, maxlen))
        && StrContains(contentType, "json", false) == -1)
    {
        return false;
    }
    return true;
}

// The key is there and not null.
bool HasRenownJsonValue(JSONObject json, const char[] key)
{
    return json.HasKey(key) && !json.IsNull(key);
}

int GetRenownJsonInt(JSONObject json, const char[] key, int fallback = 0)
{
    return json.HasKey(key) ? json.GetInt(key) : fallback;
}

bool GetRenownJsonBool(JSONObject json, const char[] key)
{
    return json.HasKey(key) && json.GetBool(key);
}

// Numbers are read both ways because a JSON 2 is an integer and a JSON 2.5 is
// a real, and each getter returns 0 for the other kind.
float ReadRenownJsonFloat(JSONObject json, const char[] key, float fallback)
{
    if (!HasRenownJsonValue(json, key))
    {
        return fallback;
    }
    float value = json.GetFloat(key);
    if (value == 0.0)
    {
        value = float(json.GetInt(key));
    }
    return value;
}

int ReadRenownJsonInt(JSONObject json, const char[] key, int fallback)
{
    if (!HasRenownJsonValue(json, key))
    {
        return fallback;
    }
    int value = json.GetInt(key);
    if (value == 0)
    {
        value = RoundToFloor(json.GetFloat(key));
    }
    return value;
}

bool ReadRenownJsonBool(JSONObject json, const char[] key)
{
    if (!HasRenownJsonValue(json, key))
    {
        return false;
    }
    return json.GetBool(key);
}

// Trimmed. True when something is left.
bool ReadRenownJsonString(JSONObject json, const char[] key, char[] buffer, int maxlen)
{
    buffer[0] = '\0';
    if (!HasRenownJsonValue(json, key))
    {
        return false;
    }
    if (!json.GetString(key, buffer, maxlen))
    {
        buffer[0] = '\0';
        return false;
    }
    TrimString(buffer);
    return buffer[0] != '\0';
}

// The string as REST in Pawn gives it, or the fallback when the key is
// missing or not a string. True when something is there.
bool GetRenownJsonString(JSONObject json, const char[] key, char[] buffer, int maxlen, const char[] fallback = "")
{
    if (!json.GetString(key, buffer, maxlen))
    {
        strcopy(buffer, maxlen, fallback);
    }
    return buffer[0] != '\0';
}

// The object or list under key, or null when the key is missing or null.
// Delete it after use.
JSONObject GetRenownJsonObject(JSONObject json, const char[] key)
{
    if (!HasRenownJsonValue(json, key))
    {
        return null;
    }
    return view_as<JSONObject>(json.Get(key));
}

JSONArray GetRenownJsonList(JSONObject json, const char[] key)
{
    if (!HasRenownJsonValue(json, key))
    {
        return null;
    }
    return view_as<JSONArray>(json.Get(key));
}

// A count the merc holds, for a payload: left out when 0 or less, and capped
// at a million so a broken cookie cannot send a huge number.
#define RENOWN_JSON_HELD_CAP 1000000

void SetRenownJsonHeld(JSONObject json, const char[] key, int held)
{
    if (held > 0)
    {
        json.SetInt(key, held > RENOWN_JSON_HELD_CAP ? RENOWN_JSON_HELD_CAP : held);
    }
}

// Joins the non-empty strings of a list into text (which starts empty), each
// made safe for chat, with separator between them: at most joinMax of them,
// read from the first scanMax entries, each cut to itemLength - 1 characters.
// Returns how many were joined.
int JoinRenownJsonStrings(JSONArray list, int joinMax, int scanMax, int itemLength, const char[] separator, char[] text, int maxlen)
{
    char[] item = new char[itemLength];
    int total = list.Length;
    int joined = 0;
    for (int index = 0; index < total && index < scanMax && joined < joinMax; index++)
    {
        if (!list.GetString(index, item, itemLength) || item[0] == '\0')
        {
            continue;
        }
        CleanRenownChatText(item, itemLength);
        if (joined > 0)
        {
            StrCat(text, maxlen, separator);
        }
        StrCat(text, maxlen, item);
        joined++;
    }
    return joined;
}

// The same for a key at the top of an answer's body, or null when the answer
// has no JSON body.
JSONObject GetRenownAnswerObject(HTTPResponse response, const char[] key)
{
    if (response.Data == null)
    {
        return null;
    }
    return GetRenownJsonObject(view_as<JSONObject>(response.Data), key);
}

JSONArray GetRenownAnswerList(HTTPResponse response, const char[] key)
{
    if (response.Data == null)
    {
        return null;
    }
    return GetRenownJsonList(view_as<JSONObject>(response.Data), key);
}
#endif
