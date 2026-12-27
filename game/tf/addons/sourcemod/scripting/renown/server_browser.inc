#if defined _RENOWN_SERVER_BROWSER_INCLUDED
    #endinput
#endif
#define _RENOWN_SERVER_BROWSER_INCLUDED

// Optional: renown.sp undefines REQUIRE_EXTENSIONS before its includes.
#include <SteamWorks>

// How the server shows in the TF2 server browser: its tags (sv_tags) and its
// "Game" column (SteamWorks_SetGameDescription).
//
// Tags: renown, renown.tf, mvm, coop and pve, plus one tag for what the
// server runs: aot, missions, expedition, gauntlet or the playlist's id. The
// tags other plugins and TF2 itself add are kept; a Renown mode tag that no
// longer fits is dropped. The cfg files no longer set sv_tags, and a change
// from anywhere else is answered on the next frame, so a map change, a cfg or
// a plugin cannot leave the server without them.
//
// Game column: "Renown | <mode>", for example "Renown | Missions". It needs
// the SteamWorks extension (32-bit srcds, tools/fetch-sourcemod-runtime.ps1);
// without it the column stays "Team Fortress" and nothing else changes.
//
// Name: with renown_region set, hostname is
// "Renown | Go to renown.tf to queue | <region>" on every server and in every
// mode (#141). Outside public Expeditions the servers have a join password,
// so the name tells a merc in the browser where to get in; the Game column
// already says what runs. With renown_region empty the cfg's hostname stays.
//
// The pool's switches call ApplyRenownServerBrowser at once, so the browser
// shows the new type while the map changes.

// Steam keeps 128 bytes of tags and 64 of game description.
#define RENOWN_BROWSER_TAGS_MAX 128
#define RENOWN_BROWSER_DESC_MAX 64
// Corrections of sv_tags per map before the plugin stops answering and logs
// it: two writers that disagree must not set it every frame.
#define RENOWN_BROWSER_MAX_FIXES 20

char g_RenownBrowserBaseTags[][] = { "renown", "renown.tf", "mvm", "coop", "pve" };
// Every mode tag this file sets; one that is not the current one is dropped.
char g_RenownBrowserModeTags[][] = { "aot", "missions", "expedition", "expeditions", "gauntlet", "blitz", "elite", "raid", "escort", "invasion", "civilian", "fort" };

ConVar g_RenownBrowserTagsCvar;
ConVar g_CvarRenownRegion;
Handle g_RenownBrowserTimer;
bool g_RenownBrowserSetting;
bool g_RenownBrowserQueued;
int g_RenownBrowserFixes;
char g_RenownBrowserDesc[RENOWN_BROWSER_DESC_MAX];

void CreateRenownServerBrowserConVars()
{
    g_CvarRenownRegion = CreateConVar("renown_region", "", "Where this server runs, for its name in the server browser: Renown | Go to renown.tf to queue | <region>. Empty leaves hostname to the cfg", FCVAR_NOTIFY);
    g_CvarRenownRegion.AddChangeHook(OnRenownRegionChanged);
}

public void OnRenownRegionChanged(ConVar cvar, const char[] oldValue, const char[] newValue)
{
    ApplyRenownBrowserHostname();
}

// Last in OnConfigsExecuted, once per map (and on a late load), after the cfg
// files and the playlist: hooks sv_tags the first time, starts the minute
// re-check that lasts as long as the plugin, and applies both.
void RenownServerBrowserConfigsExecuted()
{
    if (g_RenownBrowserTagsCvar == null)
    {
        g_RenownBrowserTagsCvar = FindConVar("sv_tags");
        if (g_RenownBrowserTagsCvar != null)
        {
            g_RenownBrowserTagsCvar.AddChangeHook(OnRenownBrowserTagsChanged);
        }
    }
    if (g_RenownBrowserTimer == null)
    {
        g_RenownBrowserTimer = CreateTimer(60.0, Timer_RenownServerBrowser, _, TIMER_REPEAT);
    }
    g_RenownBrowserFixes = 0;
    ApplyRenownServerBrowser();
}

void ApplyRenownServerBrowser()
{
    ApplyRenownBrowserTags();
    ApplyRenownBrowserDescription(false);
    ApplyRenownBrowserHostname();
}

// Whether Renown names the server (renown_region set).
bool RenownBrowserNamesServer()
{
    if (g_CvarRenownRegion == null)
    {
        return false;
    }
    char region[64];
    g_CvarRenownRegion.GetString(region, sizeof(region));
    TrimString(region);
    return region[0] != '\0';
}

void FormatRenownBrowserHostname(const char[] region, char[] hostname, int maxlen)
{
    FormatEx(hostname, maxlen, "Renown | Go to renown.tf to queue | %s", region);
}

void ApplyRenownBrowserHostname()
{
    ConVar cvar = FindConVar("hostname");
    if (cvar == null || !RenownBrowserNamesServer())
    {
        return;
    }
    char region[64], hostname[128], current[128];
    g_CvarRenownRegion.GetString(region, sizeof(region));
    TrimString(region);
    FormatRenownBrowserHostname(region, hostname, sizeof(hostname));
    cvar.GetString(current, sizeof(current));
    if (!StrEqual(current, hostname))
    {
        cvar.SetString(hostname);
    }
}

#if defined _SteamWorks_Included
// SteamWorks forgets the description when Steam reconnects.
public void SteamWorks_SteamServersConnected()
{
    ApplyRenownBrowserDescription(true);
}
#endif

public Action Timer_RenownServerBrowser(Handle timer)
{
    ApplyRenownServerBrowser();
    return Plugin_Continue;
}

public void OnRenownBrowserTagsChanged(ConVar cvar, const char[] oldValue, const char[] newValue)
{
    if (g_RenownBrowserSetting || g_RenownBrowserQueued)
    {
        return;
    }
    // Next frame: a cfg or plugin that sets several cvars finishes first, and
    // several changes in one frame cost one answer.
    g_RenownBrowserQueued = true;
    RequestFrame(Frame_RenownBrowserTags);
}

public void Frame_RenownBrowserTags(any data)
{
    g_RenownBrowserQueued = false;
    if (g_RenownBrowserFixes > RENOWN_BROWSER_MAX_FIXES)
    {
        return;
    }
    if (!ApplyRenownBrowserTags())
    {
        return;
    }
    g_RenownBrowserFixes++;
    if (g_RenownBrowserFixes > RENOWN_BROWSER_MAX_FIXES)
    {
        char tags[256];
        g_RenownBrowserTagsCvar.GetString(tags, sizeof(tags));
        LogError("sv_tags was changed back %d times on this map; Renown stops setting it until the next map. Something else keeps setting it to \"%s\".", RENOWN_BROWSER_MAX_FIXES, tags);
    }
}

// The tag and the Game column name for what the server runs now.
void GetRenownBrowserMode(char[] tag, int tagLen, char[] label, int labelLen)
{
    // AOT's renown_mode reads "rift" (modes_names.inc), so check AOT first.
    // A server the pool moved to AOT shows it before its map changes.
    if (IsRenownAotServerType() || g_Mode == Mode_Aot || g_RenownAotRuntime)
    {
        strcopy(tag, tagLen, "aot");
        strcopy(label, labelLen, "Attack on Teufort");
        return;
    }
    int playlist = GetConfiguredRenownPlaylist();
    if (playlist >= 0)
    {
        strcopy(tag, tagLen, g_RenownPlaylistIds[playlist]);
        // One Expedition tag, the same one exp_public.inc adds.
        if (StrEqual(tag, "expeditions"))
        {
            strcopy(tag, tagLen, "expedition");
        }
        strcopy(label, labelLen, g_RenownPlaylistLabels[playlist]);
        return;
    }
    if (g_Mode == Mode_Expedition)
    {
        if (IsRenownGauntletRun())
        {
            strcopy(tag, tagLen, "gauntlet");
            strcopy(label, labelLen, "Gauntlet");
            return;
        }
        strcopy(tag, tagLen, "expedition");
        strcopy(label, labelLen, "Expeditions");
        return;
    }
    strcopy(tag, tagLen, "missions");
    strcopy(label, labelLen, "Missions");
}

// True when sv_tags was set.
bool ApplyRenownBrowserTags()
{
    if (g_RenownBrowserTagsCvar == null)
    {
        return false;
    }
    char tag[32];
    char label[48];
    GetRenownBrowserMode(tag, sizeof(tag), label, sizeof(label));
    char current[512];
    g_RenownBrowserTagsCvar.GetString(current, sizeof(current));
    char wanted[RENOWN_BROWSER_TAGS_MAX];
    // A public Expedition adds its own "expedition" tag (exp_public.inc).
    BuildRenownBrowserTags(current, tag, IsRenownExpeditionPublic(), wanted, sizeof(wanted));
    if (SameRenownBrowserTags(current, wanted))
    {
        return false;
    }
    g_RenownBrowserSetting = true;
    g_RenownBrowserTagsCvar.SetString(wanted);
    g_RenownBrowserSetting = false;
    return true;
}

void ApplyRenownBrowserDescription(bool force)
{
    char tag[32];
    char label[48];
    GetRenownBrowserMode(tag, sizeof(tag), label, sizeof(label));
    char desc[RENOWN_BROWSER_DESC_MAX];
    FormatEx(desc, sizeof(desc), "Renown | %s", label);
    if (!force && StrEqual(desc, g_RenownBrowserDesc))
    {
        return;
    }
#if defined _SteamWorks_Included
    if (GetFeatureStatus(FeatureType_Native, "SteamWorks_SetGameDescription") == FeatureStatus_Available
        && SteamWorks_SetGameDescription(desc))
    {
        strcopy(g_RenownBrowserDesc, sizeof(g_RenownBrowserDesc), desc);
    }
#endif
}

bool IsRenownBrowserModeTag(const char[] tag)
{
    for (int index = 0; index < sizeof(g_RenownBrowserModeTags); index++)
    {
        if (StrEqual(tag, g_RenownBrowserModeTags[index], false))
        {
            return true;
        }
    }
    return false;
}

// True when the comma list holds this tag (case does not matter).
bool HasRenownBrowserTag(const char[] list, const char[] tag)
{
    char parts[48][64];
    int count = ExplodeString(list, ",", parts, sizeof(parts), sizeof(parts[]));
    for (int index = 0; index < count; index++)
    {
        TrimString(parts[index]);
        if (parts[index][0] != '\0' && StrEqual(parts[index], tag, false))
        {
            return true;
        }
    }
    return false;
}

// Adds a tag to the comma list when it fits in maxlen and is not there yet.
void AddRenownBrowserTag(char[] list, int maxlen, const char[] tag)
{
    if (tag[0] == '\0' || HasRenownBrowserTag(list, tag))
    {
        return;
    }
    int needed = strlen(list) + strlen(tag) + (list[0] != '\0' ? 1 : 0);
    if (needed >= maxlen)
    {
        return;
    }
    if (list[0] != '\0')
    {
        StrCat(list, maxlen, ",");
    }
    StrCat(list, maxlen, tag);
}

// The tags to set: Renown's own and the mode tag first, so they always fit,
// then every other tag from current in its order. Empty entries, repeats and
// Renown mode tags other than modeTag go (keepExpedition keeps "expedition").
void BuildRenownBrowserTags(const char[] current, const char[] modeTag, bool keepExpedition, char[] out, int maxlen)
{
    out[0] = '\0';
    for (int index = 0; index < sizeof(g_RenownBrowserBaseTags); index++)
    {
        AddRenownBrowserTag(out, maxlen, g_RenownBrowserBaseTags[index]);
    }
    AddRenownBrowserTag(out, maxlen, modeTag);
    char parts[48][64];
    int count = ExplodeString(current, ",", parts, sizeof(parts), sizeof(parts[]));
    for (int index = 0; index < count; index++)
    {
        TrimString(parts[index]);
        if (IsRenownBrowserModeTag(parts[index]) && !StrEqual(parts[index], modeTag, false)
            && !(keepExpedition && StrEqual(parts[index], "expedition", false)))
        {
            continue;
        }
        AddRenownBrowserTag(out, maxlen, parts[index]);
    }
}

// True when both lists hold the same tags, in any order: TF2 may sort sv_tags,
// and setting it again for the order alone would never end.
bool SameRenownBrowserTags(const char[] a, const char[] b)
{
    return RenownBrowserTagsWithin(a, b) && RenownBrowserTagsWithin(b, a);
}

bool RenownBrowserTagsWithin(const char[] list, const char[] other)
{
    char parts[48][64];
    int count = ExplodeString(list, ",", parts, sizeof(parts), sizeof(parts[]));
    for (int index = 0; index < count; index++)
    {
        TrimString(parts[index]);
        if (parts[index][0] != '\0' && !HasRenownBrowserTag(other, parts[index]))
        {
            return false;
        }
    }
    return true;
}

#if defined RENOWN_TESTS
public void RenownTest_ServerBrowserTags()
{
    char out[RENOWN_BROWSER_TAGS_MAX];

    // The old cfg value plus another plugin's tag: the mode tag joins, the rest stays.
    BuildRenownBrowserTags("renown.tf,renown,tf2,mvm,coop,pve,extra", "missions", false, out, sizeof(out));
    AssertStrEq("missions from the cfg tags", out, "renown,renown.tf,mvm,coop,pve,missions,tf2,extra");

    // Empty sv_tags gets the whole set.
    BuildRenownBrowserTags("", "gauntlet", false, out, sizeof(out));
    AssertStrEq("gauntlet from nothing", out, "renown,renown.tf,mvm,coop,pve,gauntlet");

    // A trailing comma, spaces, repeats and case go.
    BuildRenownBrowserTags(" extra , coop,mvm,pve,renown,renown.tf,tf2, COOP,", "aot", false, out, sizeof(out));
    AssertStrEq("aot tidies the list", out, "renown,renown.tf,mvm,coop,pve,aot,extra,tf2");

    // A mode tag left from the last playlist goes; TF2's own tags stay.
    BuildRenownBrowserTags("renown,renown.tf,mvm,coop,pve,missions,nocrits", "gauntlet", false, out, sizeof(out));
    AssertStrEq("old mode tag dropped", out, "renown,renown.tf,mvm,coop,pve,gauntlet,nocrits");

    // A public Expedition keeps exp_public.inc's tag.
    BuildRenownBrowserTags("renown,mvm,expedition", "gauntlet", true, out, sizeof(out));
    AssertTrue("public Expedition keeps expedition", HasRenownBrowserTag(out, "expedition"));
    BuildRenownBrowserTags("renown,mvm,expedition", "gauntlet", false, out, sizeof(out));
    AssertFalse("private run drops expedition", HasRenownBrowserTag(out, "expedition"));

    // Its own output again is the same: no change, no loop.
    char again[RENOWN_BROWSER_TAGS_MAX];
    BuildRenownBrowserTags("renown.tf,renown,tf2,mvm,coop,pve,extra", "missions", false, out, sizeof(out));
    BuildRenownBrowserTags(out, "missions", false, again, sizeof(again));
    AssertStrEq("stable on a second pass", again, out);

    // The same tags sorted, as TF2 may leave them, count as no change.
    AssertTrue("order does not matter", SameRenownBrowserTags("extra,coop,missions,mvm,pve,renown,renown.tf,tf2", out));
    AssertFalse("a missing tag matters", SameRenownBrowserTags("extra,coop,mvm,pve,renown,renown.tf,tf2", out));

    // Long lists stay under Steam's 128 bytes, Renown's tags first.
    char crowded[512];
    for (int index = 0; index < 20; index++)
    {
        Format(crowded, sizeof(crowded), "%s%sothertag%02d", crowded, index > 0 ? "," : "", index);
    }
    BuildRenownBrowserTags(crowded, "expedition", false, out, sizeof(out));
    AssertTrue("under 128 bytes", strlen(out) < RENOWN_BROWSER_TAGS_MAX);
    AssertTrue("crowded keeps renown", HasRenownBrowserTag(out, "renown"));
    AssertTrue("crowded keeps the mode", HasRenownBrowserTag(out, "expedition"));
    AssertTrue("crowded keeps some others", HasRenownBrowserTag(out, "othertag00"));

    char hostname[128];
    FormatRenownBrowserHostname("Singapore", hostname, sizeof(hostname));
    AssertStrEq("name: Renown, where to queue, the region", hostname, "Renown | Go to renown.tf to queue | Singapore");
}
#endif
