#if defined _RENOWN_SERVER_IDENTITY_INCLUDED
    #endinput
#endif
#define _RENOWN_SERVER_IDENTITY_INCLUDED

// How a Renown server shows in the TF2 server browser, whatever its cfg
// files say. It follows what the server runs now: its playlist (a queue
// order can switch an empty server to another one) or, with no playlist,
// its mode.
//   - Tags (sv_tags): renown and renown.tf, plus the tags of what runs now:
//     mvm on an MvM map, missions, expedition or aot for the mode, and the
//     playlist (gauntlet, blitz, elite, raid, escort, invasion). Every other
//     tag stays: TF2's own, the operator's (tf2, coop, pve) and other
//     plugins' (bwree). A Renown mode tag that no longer fits is taken out.
//   - Game column: "Renown | <playlist or mode>", from SDKHooks'
//     OnGetGameDescription, the engine's own game name call.
//   - Name (hostname), with renown_region set: "Renown | <playlist or
//     mode> | <region>", so a server the pool switched to another type shows
//     it. With renown_region empty the cfg's hostname stays.
// RenownServerIdentity_Apply runs after the configs and on every mode change
// (ApplyRenownExtras), and again the next frame whenever sv_tags,
// renown_playlist, renown_mode or renown_region change, so a later cfg or plugin cannot
// leave the tags wrong. Server cvars and an engine hook only: nothing here
// touches a client.

// Steam's limit for the tags, k_cbMaxGameServerTags, with the terminator.
#define RENOWN_IDENTITY_TAGS_MAX 128
#define RENOWN_IDENTITY_TAG_LENGTH 32
#define RENOWN_IDENTITY_TAG_COUNT 32
// Sets in one minute before Renown stops answering a plugin that keeps
// changing sv_tags back (and tries again a minute later).
#define RENOWN_IDENTITY_MAX_SETS 10

// The tags Renown puts in and takes out as the mode and playlist change.
char g_RenownIdentityModeTags[][] = { "mvm", "aot", "missions", "expedition", "gauntlet", "blitz", "elite", "raid", "escort", "invasion" };

ConVar g_CvarRenownIdentityTags;
ConVar g_CvarRenownRegion;
bool g_RenownIdentityQueued;
bool g_RenownIdentityRetrying;
bool g_RenownIdentityFightLogged;
float g_RenownIdentityWindowStart;
int g_RenownIdentitySets;

void CreateRenownIdentityConVars()
{
    g_CvarRenownRegion = CreateConVar("renown_region", "", "Where this server runs, for its name in the server browser: Renown | <playlist> | <region>. Empty leaves hostname to the cfg", FCVAR_NOTIFY);
}

// The tags, the name and the game name for what runs now.
void RenownServerIdentity_Apply()
{
    ApplyRenownIdentityHostname();
    if (g_CvarRenownIdentityTags == null)
    {
        g_CvarRenownIdentityTags = FindConVar("sv_tags");
        if (g_CvarRenownIdentityTags == null)
        {
            return;
        }
        g_CvarRenownIdentityTags.AddChangeHook(OnRenownIdentityCvarChanged);
        g_CvarPlaylist.AddChangeHook(OnRenownIdentityCvarChanged);
        g_CvarMode.AddChangeHook(OnRenownIdentityCvarChanged);
        if (g_CvarRenownRegion != null)
        {
            g_CvarRenownRegion.AddChangeHook(OnRenownIdentityCvarChanged);
        }
    }
    char wanted[RENOWN_IDENTITY_TAGS_MAX];
    GetRenownIdentityWantedTags(GetRenownIdentityMode(), IsMvMMap(), IsRenownGauntletRun(), GetConfiguredRenownPlaylist(), wanted, sizeof(wanted));
    char current[512];
    g_CvarRenownIdentityTags.GetString(current, sizeof(current));
    char tags[RENOWN_IDENTITY_TAGS_MAX];
    if (!BuildRenownIdentityTags(current, wanted, tags, sizeof(tags)))
    {
        return;
    }
    float now = GetEngineTime();
    if (now - g_RenownIdentityWindowStart > 60.0)
    {
        g_RenownIdentityWindowStart = now;
        g_RenownIdentitySets = 0;
    }
    if (++g_RenownIdentitySets > RENOWN_IDENTITY_MAX_SETS)
    {
        if (!g_RenownIdentityFightLogged)
        {
            g_RenownIdentityFightLogged = true;
            LogError("Something keeps changing sv_tags (now \"%s\"); Renown sets \"%s\" again in a minute", current, tags);
        }
        if (!g_RenownIdentityRetrying)
        {
            g_RenownIdentityRetrying = true;
            CreateTimer(60.0, Timer_RenownIdentityRetry);
        }
        return;
    }
    g_CvarRenownIdentityTags.SetString(tags);
}

public void OnRenownIdentityCvarChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    // The next frame: the engine sorts sv_tags in its own change callback,
    // and a playlist switch sets the mode after renown_playlist.
    if (!g_RenownIdentityQueued)
    {
        g_RenownIdentityQueued = true;
        RequestFrame(Frame_RenownIdentity);
    }
}

public void Frame_RenownIdentity(any unused)
{
    g_RenownIdentityQueued = false;
    RenownServerIdentity_Apply();
}

public Action Timer_RenownIdentityRetry(Handle timer)
{
    g_RenownIdentityRetrying = false;
    RenownServerIdentity_Apply();
    return Plugin_Stop;
}

// SDKHooks asks for the game name whenever the engine does.
public Action OnGetGameDescription(char gameDesc[64])
{
    char label[32];
    GetRenownIdentityLabel(GetRenownIdentityMode(), IsRenownGauntletRun(), GetConfiguredRenownPlaylist(), label, sizeof(label));
    FormatEx(gameDesc, sizeof(gameDesc), "Renown | %s", label);
    return Plugin_Changed;
}

// The mode the browser shows: Attack on Teufort as soon as the pool switches
// the server to it, before the map change makes it the mode.
RenownMode GetRenownIdentityMode()
{
    return IsRenownAotServerType() ? Mode_Aot : g_Mode;
}

// Whether Renown names the server (renown_region set).
bool RenownIdentityNamesServer()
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

void FormatRenownIdentityHostname(const char[] label, const char[] region, char[] hostname, int maxlen)
{
    FormatEx(hostname, maxlen, "Renown | %s | %s", label, region);
}

void ApplyRenownIdentityHostname()
{
    ConVar cvar = FindConVar("hostname");
    if (cvar == null || !RenownIdentityNamesServer())
    {
        return;
    }
    char region[64], label[32], hostname[128], current[128];
    g_CvarRenownRegion.GetString(region, sizeof(region));
    TrimString(region);
    GetRenownIdentityLabel(GetRenownIdentityMode(), IsRenownGauntletRun(), GetConfiguredRenownPlaylist(), label, sizeof(label));
    FormatRenownIdentityHostname(label, region, hostname, sizeof(hostname));
    cvar.GetString(current, sizeof(current));
    if (!StrEqual(current, hostname))
    {
        cvar.SetString(hostname);
    }
}

// The playlist's name; with no playlist, the mode's.
void GetRenownIdentityLabel(RenownMode mode, bool gauntlet, int playlist, char[] label, int maxlen)
{
    if (playlist >= 0)
    {
        strcopy(label, maxlen, g_RenownPlaylistLabels[playlist]);
    }
    else if (mode == Mode_Aot)
    {
        strcopy(label, maxlen, "Attack on Teufort");
    }
    else if (mode == Mode_Expedition)
    {
        strcopy(label, maxlen, gauntlet ? "Gauntlet" : "Expeditions");
    }
    else
    {
        strcopy(label, maxlen, "Missions");
    }
}

void GetRenownIdentityWantedTags(RenownMode mode, bool mvmMap, bool gauntlet, int playlist, char[] tags, int maxlen)
{
    strcopy(tags, maxlen, "renown,renown.tf");
    if (mvmMap)
    {
        StrCat(tags, maxlen, ",mvm");
    }
    switch (mode)
    {
        case Mode_Rift: StrCat(tags, maxlen, ",missions");
        case Mode_Expedition: StrCat(tags, maxlen, ",expedition");
        case Mode_Aot: StrCat(tags, maxlen, ",aot");
    }
    if (gauntlet)
    {
        StrCat(tags, maxlen, ",gauntlet");
    }
    if (playlist >= 0)
    {
        // A repeat (missions in Missions) goes when the tags are split.
        StrCat(tags, maxlen, ",");
        if (StrEqual(g_RenownPlaylistIds[playlist], "expeditions"))
        {
            StrCat(tags, maxlen, "expedition");
        }
        else
        {
            StrCat(tags, maxlen, g_RenownPlaylistIds[playlist]);
        }
    }
}

int FindRenownIdentityTag(const char[][] tags, int count, const char[] tag)
{
    for (int index = 0; index < count; index++)
    {
        if (StrEqual(tags[index], tag, false))
        {
            return index;
        }
    }
    return -1;
}

bool IsRenownIdentityModeTag(const char[] tag)
{
    return FindRenownIdentityTag(g_RenownIdentityModeTags, sizeof(g_RenownIdentityModeTags), tag) != -1;
}

// Splits a tag list into trimmed, lower case tags with no empty ones and no
// repeats. parts is the number of pieces before that, so a list with empty
// or repeated tags can be told apart.
int SplitRenownIdentityTags(const char[] list, char tags[RENOWN_IDENTITY_TAG_COUNT][RENOWN_IDENTITY_TAG_LENGTH], int &parts)
{
    char pieces[RENOWN_IDENTITY_TAG_COUNT][RENOWN_IDENTITY_TAG_LENGTH];
    parts = list[0] == '\0' ? 0 : ExplodeString(list, ",", pieces, sizeof(pieces), sizeof(pieces[]));
    int count = 0;
    for (int index = 0; index < parts; index++)
    {
        TrimString(pieces[index]);
        for (int at = 0; pieces[index][at] != '\0'; at++)
        {
            pieces[index][at] = CharToLower(pieces[index][at]);
        }
        if (pieces[index][0] != '\0' && FindRenownIdentityTag(tags, count, pieces[index]) == -1)
        {
            strcopy(tags[count], sizeof(tags[]), pieces[index]);
            count++;
        }
    }
    return count;
}

// Adds a tag at the end when it fits; false when it does not.
bool AppendRenownIdentityTag(char[] list, int maxlen, const char[] tag)
{
    int length = strlen(list);
    if (length + strlen(tag) + (length > 0 ? 1 : 0) >= maxlen)
    {
        return false;
    }
    if (length > 0)
    {
        StrCat(list, maxlen, ",");
    }
    StrCat(list, maxlen, tag);
    return true;
}

// sv_tags as Renown wants them: the wanted tags first, so the length limit
// never drops one, then every current tag but a Renown mode tag that is not
// wanted. True when that differs from current as a set (or current has
// empty or repeated tags): the engine sorts sv_tags, so order is no change.
bool BuildRenownIdentityTags(const char[] current, const char[] wanted, char[] result, int maxlen)
{
    char have[RENOWN_IDENTITY_TAG_COUNT][RENOWN_IDENTITY_TAG_LENGTH];
    char want[RENOWN_IDENTITY_TAG_COUNT][RENOWN_IDENTITY_TAG_LENGTH];
    char kept[RENOWN_IDENTITY_TAG_COUNT][RENOWN_IDENTITY_TAG_LENGTH];
    int haveParts, wantParts, keptParts;
    int haveCount = SplitRenownIdentityTags(current, have, haveParts);
    int wantCount = SplitRenownIdentityTags(wanted, want, wantParts);
    result[0] = '\0';
    for (int index = 0; index < wantCount; index++)
    {
        AppendRenownIdentityTag(result, maxlen, want[index]);
    }
    for (int index = 0; index < haveCount; index++)
    {
        if (FindRenownIdentityTag(want, wantCount, have[index]) == -1 && !IsRenownIdentityModeTag(have[index]))
        {
            AppendRenownIdentityTag(result, maxlen, have[index]);
        }
    }
    int keptCount = SplitRenownIdentityTags(result, kept, keptParts);
    if (keptCount != haveCount || haveParts != haveCount)
    {
        return true;
    }
    for (int index = 0; index < keptCount; index++)
    {
        if (FindRenownIdentityTag(have, haveCount, kept[index]) == -1)
        {
            return true;
        }
    }
    return false;
}

#if defined RENOWN_TESTS
#include <testing>

public void RenownTest_ServerIdentity()
{
    char tags[RENOWN_IDENTITY_TAGS_MAX];
    char wanted[RENOWN_IDENTITY_TAGS_MAX];
    int missions = FindRenownPlaylist("missions");
    int expeditions = FindRenownPlaylist("expeditions");
    int gauntlet = FindRenownPlaylist("gauntlet");

    GetRenownIdentityWantedTags(Mode_Rift, true, false, missions, wanted, sizeof(wanted));
    AssertTrue("Missions: renown, mvm and missions", StrEqual(wanted, "renown,renown.tf,mvm,missions,missions"));
    AssertTrue("Missions: the cfg's mvm stays, bwree and tf2 stay", BuildRenownIdentityTags("bwree,coop,mvm,pve,renown,renown.tf,tf2", wanted, tags, sizeof(tags)));
    AssertTrue("Missions: tags", StrEqual(tags, "renown,renown.tf,mvm,missions,bwree,coop,pve,tf2"));
    AssertFalse("Missions: set again, sorted, it is no change", BuildRenownIdentityTags("bwree,coop,missions,mvm,pve,renown,renown.tf,tf2", wanted, tags, sizeof(tags)));

    GetRenownIdentityWantedTags(Mode_Expedition, true, true, gauntlet, wanted, sizeof(wanted));
    BuildRenownIdentityTags("tf2,mvm,missions,coop", wanted, tags, sizeof(tags));
    AssertTrue("Gauntlet switch: missions goes, expedition and gauntlet come", StrEqual(tags, "renown,renown.tf,mvm,expedition,gauntlet,tf2,coop"));

    GetRenownIdentityWantedTags(Mode_Expedition, true, false, expeditions, wanted, sizeof(wanted));
    AssertTrue("Expeditions: one expedition tag", StrEqual(wanted, "renown,renown.tf,mvm,expedition,expedition"));

    GetRenownIdentityWantedTags(Mode_Aot, false, false, -1, wanted, sizeof(wanted));
    BuildRenownIdentityTags("bwree,coop,mvm,pve,renown,renown.tf,tf2,", wanted, tags, sizeof(tags));
    AssertTrue("AOT: no mvm, no empty tag", StrEqual(tags, "renown,renown.tf,aot,bwree,coop,pve,tf2"));
    AssertTrue("a repeated tag is a change", BuildRenownIdentityTags("renown,renown.tf,aot,aot", wanted, tags, sizeof(tags)));
    AssertTrue("a repeated tag goes", StrEqual(tags, "renown,renown.tf,aot"));
    AssertFalse("upper case is the same tag", BuildRenownIdentityTags("RENOWN,Renown.TF,AOT", wanted, tags, sizeof(tags)));

    char longTags[512] = "renown,renown.tf,aot";
    for (int index = 0; index < 20; index++)
    {
        Format(longTags, sizeof(longTags), "%s,operatortag%d", longTags, index);
    }
    BuildRenownIdentityTags(longTags, wanted, tags, sizeof(tags));
    AssertTrue("under Steam's tag limit", strlen(tags) < RENOWN_IDENTITY_TAGS_MAX);
    AssertEq("the Renown tags kept when the list is too long", StrContains(tags, "renown,renown.tf,aot,"), 0);

    char label[32];
    GetRenownIdentityLabel(Mode_Rift, false, missions, label, sizeof(label));
    AssertTrue("game name: Missions", StrEqual(label, "Missions"));
    GetRenownIdentityLabel(Mode_Expedition, true, gauntlet, label, sizeof(label));
    AssertTrue("game name: Gauntlet", StrEqual(label, "Gauntlet"));
    GetRenownIdentityLabel(Mode_Expedition, false, -1, label, sizeof(label));
    AssertTrue("game name: Expeditions without a playlist", StrEqual(label, "Expeditions"));
    GetRenownIdentityLabel(Mode_Aot, false, -1, label, sizeof(label));
    AssertTrue("game name: Attack on Teufort without a playlist", StrEqual(label, "Attack on Teufort"));
    GetRenownIdentityLabel(Mode_Rift, false, FindRenownPlaylist("elite"), label, sizeof(label));
    AssertTrue("game name: the playlist's, Elite Ops", StrEqual(label, "Elite Ops"));

    char hostname[128];
    FormatRenownIdentityHostname(label, "Singapore", hostname, sizeof(hostname));
    AssertTrue("name: Renown, the playlist, the region", StrEqual(hostname, "Renown | Elite Ops | Singapore"));
    GetRenownIdentityLabel(Mode_Aot, false, -1, label, sizeof(label));
    FormatRenownIdentityHostname(label, "Singapore", hostname, sizeof(hostname));
    AssertTrue("name: Attack on Teufort in the pool", StrEqual(hostname, "Renown | Attack on Teufort | Singapore"));
}
#endif
