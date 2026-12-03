#if defined _RENOWN_ADVERTS_PROMO_INCLUDED
    #endinput
#endif
#define _RENOWN_ADVERTS_PROMO_INCLUDED

// Chat adverts: the copy of the Alchemy line. Included from adverts.inc.
//
// It comes from the shared tentpole calendar
// (packages/game-data/src/tentpoles.ts, surface "renown-chat") through
//   GET {renown_api_url}/api/renown/tentpoles?surface=renown-chat
//   -> {"promo": {"campaign", "loud", "headline", "body", "cta", "url"} | null}
// fetched at map start and every 30 minutes. The chat line is headline and
// url (the url carries the UTM tags, the only tracking chat has). While a
// tentpole runs ("loud") the line is also posted once at map start. When the
// API is not configured or the fetch fails, the entry's own text from the
// config is used. A null promo means the calendar has nothing for chat, and
// the Alchemy line is skipped.

#define RENOWN_ADVERTS_PROMO_REFRESH 1800.0
#define RENOWN_ADVERTS_SURFACE "renown-chat"

// The calendar's answer for this map.
enum RenownAdvertPromoState
{
    AdvertPromo_Unknown,  // not fetched, or the fetch failed: use the config
    AdvertPromo_None,     // the calendar has nothing for chat
    AdvertPromo_Live,
};
RenownAdvertPromoState g_AdvertPromoState;
char g_AdvertPromoHeadline[128];
char g_AdvertPromoUrl[256];
bool g_AdvertPromoLoud;
int g_AdvertPromoSerial;
// A loud tentpole line still to post once on this map.
bool g_AdvertLoudPending;

// A new map: nothing known yet, answers for the last map are dropped.
void ResetRenownAdvertPromo()
{
    g_AdvertLoudPending = false;
    g_AdvertPromoState = AdvertPromo_Unknown;
    g_AdvertPromoSerial = (g_AdvertPromoSerial + 1) & 0xFFFFFF;
    // Dies with the map; the next map start makes a new one.
    CreateTimer(RENOWN_ADVERTS_PROMO_REFRESH, Timer_RenownAdvertPromoRefresh, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

public Action Timer_RenownAdvertPromoRefresh(Handle timer)
{
    RequestRenownAdvertPromo(false);
    return Plugin_Continue;
}

void RequestRenownAdvertPromo(bool mapStart)
{
#if defined _ripext_included_
    if (GetExtensionFileStatus("rip.ext") != 1)
    {
        return;
    }
    char base[256];
    if (!GetRenownApiBase(base, sizeof(base)))
    {
        return;
    }
    char url[384];
    FormatEx(url, sizeof(url), "%s/api/renown/tentpoles", base);
    HTTPRequest request = NewRenownJsonRequest(url);
    request.AppendQueryParam("surface", "%s", RENOWN_ADVERTS_SURFACE);
    request.Get(OnRenownAdvertPromoResponse, (g_AdvertPromoSerial << 1) | (mapStart ? 1 : 0));
#else
    // Without REST in Pawn the config's own Alchemy line is used.
    #pragma unused mapStart
#endif
}

#if defined _ripext_included_
public void OnRenownAdvertPromoResponse(HTTPResponse response, any value, const char[] error)
{
    if ((value >> 1) != g_AdvertPromoSerial)
    {
        // Sent for an earlier map.
        return;
    }
    bool mapStart = (value & 1) != 0;
    if (!ReadRenownAdvertPromo(response))
    {
        // Back to the config's own line.
        g_AdvertPromoState = AdvertPromo_Unknown;
        return;
    }
    if (mapStart && g_AdvertPromoState == AdvertPromo_Live && g_AdvertPromoLoud)
    {
        g_AdvertLoudPending = true;
    }
}

bool ReadRenownAdvertPromo(HTTPResponse response)
{
    if (response.Status != HTTPStatus_OK)
    {
        return false;
    }
    char contentType[96];
    if (!IsRenownJsonContent(response, contentType, sizeof(contentType)))
    {
        return false;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (root == null || !root.HasKey("promo"))
    {
        return false;
    }
    if (root.IsNull("promo"))
    {
        g_AdvertPromoState = AdvertPromo_None;
        return true;
    }
    JSONObject promo = view_as<JSONObject>(root.Get("promo"));
    if (promo == null)
    {
        return false;
    }
    char headline[sizeof(g_AdvertPromoHeadline)], url[sizeof(g_AdvertPromoUrl)];
    bool ok = ReadRenownJsonString(promo, "headline", headline, sizeof(headline)) && ReadRenownJsonString(promo, "url", url, sizeof(url));
    bool loud = ok && ReadRenownJsonBool(promo, "loud");
    delete promo;
    CleanRenownAdvertText(headline);
    if (!ok || headline[0] == '\0' || !IsRenownAdvertUrl(url))
    {
        return false;
    }
    strcopy(g_AdvertPromoHeadline, sizeof(g_AdvertPromoHeadline), headline);
    strcopy(g_AdvertPromoUrl, sizeof(g_AdvertPromoUrl), url);
    g_AdvertPromoLoud = loud;
    g_AdvertPromoState = AdvertPromo_Live;
    return true;
}
#endif
