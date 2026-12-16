#if defined _RENOWN_VERSION_INCLUDED
    #endinput
#endif
#define _RENOWN_VERSION_INCLUDED

// Which build a server runs, so anyone can check an update landed: sm_version
// (!version in chat) answers the asking player with two lines, Renown's and
// the Attack on Teufort plugin's it runs beside:
//   Renown 2026.12.13 build 1768f48, built 2026-12-13
//   AOT 1.1.2 build 4fc7634, built 2026-12-12
// Renown has no release numbers: its version is the day of its commit (UTC),
// its build the commit. AOT's are what the AOT plugin running here says:
// aot_version (its release), aot_build and aot_build_date (the commit
// tools/aot.lock.json pins and its day, stamped when the package compiles
// aot.sp). An AOT that does not say its build shows the pinned commit.
// AOT's own !version stays quiet while the library "renown" is loaded.
//
// The stamp is written at compile time by tools/plugin-build-stamp.ts
// (tools/compile-sourcemod.ps1, tools/plugin-linux.sh): renown_build.inc in a
// folder of its own, never in the repo. A compile without it is a local
// build. The heartbeat reports the same (heartbeat.inc, AddRenownBuildFields).

#tryinclude <renown_build>

#if !defined RENOWN_BUILD_COMMIT
    #define RENOWN_BUILD_COMMIT ""
#endif
#if !defined RENOWN_BUILD_VERSION
    #define RENOWN_BUILD_VERSION ""
#endif
#if !defined RENOWN_BUILT_DAY
    #define RENOWN_BUILT_DAY ""
#endif
#if !defined RENOWN_AOT_COMMIT
    #define RENOWN_AOT_COMMIT ""
#endif
// The version SourceMod sees (myinfo, sm plugins list): one per build, the
// commit day and the commit, "2026.12.13.dfff0a5221", because a server installs
// a released build when its version differs from the one it runs
// (renown_updater.sp). A local build keeps RENOWN_VERSION.
#if !defined RENOWN_PLUGIN_VERSION
    #define RENOWN_PLUGIN_VERSION RENOWN_VERSION
#endif

void InitRenownVersion()
{
    RegConsoleCmd("sm_version", Command_RenownVersion, "sm_version: the Renown and Attack on Teufort builds this server runs");
}

// The first seven characters of a commit, or "local" without one.
void ShortRenownCommit(const char[] commit, char[] build, int size)
{
    if (strlen(commit) < 7)
    {
        strcopy(build, size, "local");
        return;
    }
    strcopy(build, size < 8 ? size : 8, commit);
}

// ", built 2026-12-13", or nothing for a build without a day.
void RenownBuiltSuffix(char[] suffix, int size)
{
    if (strlen(RENOWN_BUILT_DAY) == 0)
    {
        suffix[0] = '\0';
        return;
    }
    Format(suffix, size, ", built %s", RENOWN_BUILT_DAY);
}

// One of the AOT plugin's convars, trimmed; empty when it has none.
void GetRenownAotConVar(const char[] name, char[] value, int size)
{
    ConVar cvar = FindConVar(name);
    value[0] = '\0';
    if (cvar != null)
    {
        cvar.GetString(value, size);
        TrimString(value);
    }
}

// The release of the AOT plugin running here; false when AOT is not loaded.
// Its own version comes first: aot_version keeps the value of the first AOT
// loaded since the server started, so a release installed at a map change
// would still show the old one there.
bool GetRenownAotVersion(char[] version, int size)
{
    if (!LibraryExists("aot"))
    {
        version[0] = '\0';
        return false;
    }
    Handle aot = FindPluginByFile("aot.smx");
    if (aot != null && GetPluginInfo(aot, PlInfo_Version, version, size) && version[0] != '\0')
    {
        return true;
    }
    GetRenownAotConVar("aot_version", version, size);
    return version[0] != '\0';
}

// The commit the AOT plugin running here was built from (aot_build), else
// the one tools/aot.lock.json pinned for this package.
void GetRenownAotCommit(char[] commit, int size)
{
    GetRenownAotConVar("aot_build", commit, size);
    if (strlen(commit) != 40)
    {
        strcopy(commit, size, RENOWN_AOT_COMMIT);
    }
}

public Action Command_RenownVersion(int client, int args)
{
    char build[8], suffix[24], version[16], aot[16];
    ShortRenownCommit(RENOWN_BUILD_COMMIT, build, sizeof(build));
    RenownBuiltSuffix(suffix, sizeof(suffix));
    // A compile without the stamp (the plugin test builds) has no version
    // day: the plugin's own version stands in.
    strcopy(version, sizeof(version), RENOWN_BUILD_VERSION);
    if (version[0] == '\0')
    {
        strcopy(version, sizeof(version), RENOWN_VERSION);
    }
    RenownReply(client, "Renown {value}%s{reset} build {value}%s{reset}%s", version, build, suffix);

    char aotCommit[48], aotDay[16];
    GetRenownAotCommit(aotCommit, sizeof(aotCommit));
    ShortRenownCommit(aotCommit, build, sizeof(build));
    if (GetRenownAotVersion(aot, sizeof(aot)))
    {
        GetRenownAotConVar("aot_build_date", aotDay, sizeof(aotDay));
        suffix[0] = '\0';
        if (aotDay[0] != '\0')
        {
            Format(suffix, sizeof(suffix), ", built %s", aotDay);
        }
        RenownReply(client, "AOT {value}%s{reset} build {value}%s{reset}%s", aot, build, suffix);
    }
    else
    {
        ShortRenownCommit(RENOWN_AOT_COMMIT, build, sizeof(build));
        RenownReply(client, "AOT {error}not loaded{reset}, pinned build {value}%s{reset}", build);
    }
    return Plugin_Handled;
}

#if defined _ripext_included_
// The build fields of the heartbeat: the staff list of server builds on
// renown.tf compares them with master. A local build sends none, and the
// list says the server has not reported a build.
void AddRenownBuildFields(JSONObject payload)
{
    if (strlen(RENOWN_BUILD_COMMIT) == 40)
    {
        payload.SetString("buildCommit", RENOWN_BUILD_COMMIT);
        payload.SetString("buildVersion", RENOWN_BUILD_VERSION);
    }
    char aotCommit[48];
    GetRenownAotCommit(aotCommit, sizeof(aotCommit));
    if (strlen(aotCommit) == 40)
    {
        payload.SetString("aotCommit", aotCommit);
    }
    char aot[16];
    if (GetRenownAotVersion(aot, sizeof(aot)))
    {
        payload.SetString("aotVersion", aot);
    }
}
#endif
