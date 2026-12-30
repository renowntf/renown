#if defined _RENOWN_GAUNTLET_MISSION_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_MISSION_INCLUDED

// Gauntlet: a generated mission, a new one each run (renowntf/renown#13).
//
//   GET <renown_api_url>/api/renown/gauntlet/mission.pop?map=&mission=&mercs=
//
// The API rolls a seed for the map, the stock mission's difficulty and the
// squad's size, and answers the population file (game-data
// gauntlet-procgen.ts). Its first line names the seed:
//
//   // renown-gauntlet v1 <seed> <map> <waves>
//
// Once mercs are on RED before wave 1 the plugin asks for one, checks the
// whole file, moves it to scripts/population/<map>_gauntlet_<seed>.pop and
// loads it through the playlist (playlist_apply.inc), so the Bot Multiplier
// works on it too. The run keeps the stock mission's name everywhere; the
// seed goes with the run to the API (exp_session.inc), to the log and to the
// squad. The file itself is gauntlet_mission_pop.inc's.
//
// With no answer in time, a map the generator does not cover, or a file with
// something wrong in it, the run plays the stock mission. Nothing is loaded
// once wave 1 started. renown_gauntlet_generated 0 turns it off.
// Included from gauntlet.inc.

// Seconds from the first merc on RED to the call, for a squad that arrives
// together, then the longest wait for the answer and for TF2 to load it.
#define RENOWN_GAUNTLET_MISSION_SETTLE 3.0
#define RENOWN_GAUNTLET_MISSION_WAIT 15.0
#define RENOWN_GAUNTLET_MISSION_LOAD 10.0

enum RenownGauntletMissionStage
{
    // Nothing left to do for this run.
    GauntletMission_Settled = 0,
    // Waits for mercs, then asks.
    GauntletMission_Wanted,
    GauntletMission_Asked,
    // TF2 was told to load it.
    GauntletMission_Loading
}

ConVar g_CvarGauntletGenerated;
// The stock mission the generated one stands for. A cvar, so a plugin reload
// in the middle of a run still knows it.
ConVar g_CvarGauntletStock;

RenownGauntletMissionStage g_GauntletMissionStage = GauntletMission_Settled;
// Counts the calls: an answer to an older one is dropped.
int g_GauntletMissionSerial;
// Engine time: when to ask (0 = nobody here yet), or when to stop waiting.
float g_GauntletMissionAt;
// The file being loaded, without ".pop", and its seed.
char g_GauntletMissionFile[RENOWN_MAX_RUN_MISSION];
char g_GauntletMissionSeed[RENOWN_GAUNTLET_SEED_LENGTH + 1];
int g_GauntletMissionMercs;
// This run plays the stock mission, whatever is loaded now.
bool g_GauntletMissionStockOnly;
// The seed of the mission the squad began, empty for the stock mission.
char g_GauntletRunSeed[RENOWN_GAUNTLET_SEED_LENGTH + 1];

void CreateRenownGauntletMissionConVars()
{
    g_CvarGauntletGenerated = CreateConVar("renown_gauntlet_generated", "1", "Each Gauntlet run plays a new generated mission from the Renown API; 0, or no answer: the stock mission", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarGauntletStock = CreateConVar("renown_gauntlet_stock_mission", "", "Set by Renown: the stock mission the loaded generated Gauntlet mission stands for. Do not set it in a config.", FCVAR_DONTRECORD);
}

// ---- The run ----------------------------------------------------------------

// From ResetRenownGauntletRun: a new run wants a new mission.
void ResetRenownGauntletMission()
{
    g_GauntletMissionSerial++;
    g_GauntletMissionStage = GauntletMission_Wanted;
    g_GauntletMissionAt = 0.0;
    g_GauntletMissionFile[0] = '\0';
    g_GauntletMissionSeed[0] = '\0';
    g_GauntletMissionStockOnly = false;
    g_GauntletRunSeed[0] = '\0';
}

void RenownGauntletMissionMapStart()
{
    char loaded[RENOWN_MAX_RUN_MISSION], seed[RENOWN_GAUNTLET_SEED_LENGTH + 1];
    if (!ReadRenownLoadedGauntletMission(loaded, sizeof(loaded), seed, sizeof(seed)))
    {
        loaded[0] = '\0';
        g_CvarGauntletStock.SetString("");
    }
    RemoveOldRenownGauntletMissions(loaded);
}

// The generated mission TF2 has loaded, without the Bot Multiplier's part of
// its name. False while it plays any other mission.
bool ReadRenownLoadedGauntletMission(char[] loaded, int maxlen, char[] seed, int seedLength)
{
    seed[0] = '\0';
    return IsMvMMap() && ReadRenownMvmPopfile(loaded, maxlen) && ReadRenownGauntletMissionName(loaded, seed, seedLength) != -1;
}

// The run's mission name for a popfile the game reports: the stock mission
// the generated one stands for, else the map's own.
void RestoreRenownGauntletMissionName(char[] popfile, int maxlen)
{
    char seed[RENOWN_GAUNTLET_SEED_LENGTH + 1], stockMission[RENOWN_MAX_RUN_MISSION];
    int at = ReadRenownGauntletMissionName(popfile, seed, sizeof(seed));
    if (at == -1)
    {
        return;
    }
    g_CvarGauntletStock.GetString(stockMission, sizeof(stockMission));
    if (stockMission[0] != '\0')
    {
        strcopy(popfile, maxlen, stockMission);
        return;
    }
    popfile[at] = '\0';
}

// The generated mission to load in place of the stock mission `popfile`: the
// one just fetched, or the one that is loaded, so the playlist can be applied
// again in the middle of a run. False: load the stock mission.
bool PrepareRenownGauntletMission(const char[] popfile, char[] file, int maxlen)
{
    if (g_GauntletMissionStockOnly || g_RenownAotRuntime || !IsMvMMap() || !IsRenownGauntletRun())
    {
        return false;
    }
    char stockMission[RENOWN_MAX_RUN_MISSION];
    g_CvarGauntletStock.GetString(stockMission, sizeof(stockMission));
    if (!StrEqual(stockMission, popfile, false))
    {
        return false;
    }
    if (g_GauntletMissionStage == GauntletMission_Loading)
    {
        strcopy(file, maxlen, g_GauntletMissionFile);
        return true;
    }
    char loaded[RENOWN_MAX_RUN_MISSION], seed[RENOWN_GAUNTLET_SEED_LENGTH + 1];
    if (!ReadRenownLoadedGauntletMission(loaded, sizeof(loaded), seed, sizeof(seed)))
    {
        return false;
    }
    strcopy(file, maxlen, loaded);
    return true;
}

// The stock mission of this run: the playlist's, or the one that is loaded.
void GetRenownGauntletStockMission(char[] stockMission, int maxlen)
{
    if (g_PlaylistActive && g_Playlist.popfile[0] != '\0')
    {
        strcopy(stockMission, maxlen, g_Playlist.popfile);
        return;
    }
    ResolveRenownMission(stockMission, maxlen);
}

bool LoadRenownGauntletMission(const char[] stockMission)
{
    if (!ApplyRenownPlaylistPopfile(stockMission, RenownBotsLevel(g_RenownModifierBits)))
    {
        return false;
    }
    // Another mission can take another level of the Bot Multiplier.
    int bits = RenownBitsWithLoadedBots(g_RenownModifierBits);
    if (bits != g_RenownModifierBits)
    {
        g_Playlist.modifierBits = bits;
        SetRenownModifiers(bits, g_RenownPlaylistXpMultiplier);
    }
    return true;
}

// The run plays the stock mission. A generated one still loaded from the run
// before makes way for it, never once wave 1 started. `broken` for what
// should not happen.
void KeepRenownGauntletStockMission(const char[] reason, bool broken = false)
{
    g_GauntletMissionSerial++;
    g_GauntletMissionStage = GauntletMission_Settled;
    g_GauntletMissionFile[0] = '\0';
    g_GauntletMissionSeed[0] = '\0';
    char loaded[RENOWN_MAX_RUN_MISSION], seed[RENOWN_GAUNTLET_SEED_LENGTH + 1], stockMission[RENOWN_MAX_RUN_MISSION];
    GetRenownGauntletStockMission(stockMission, sizeof(stockMission));
    if (ReadRenownLoadedGauntletMission(loaded, sizeof(loaded), seed, sizeof(seed)) && !g_GauntletLocked && !IsRenownMvmWaveRunning())
    {
        g_GauntletMissionStockOnly = true;
        LoadRenownGauntletMission(stockMission);
    }
    RenownTrace("gauntlet_mission_stock", "mission=%s reason=%s", stockMission, reason);
    if (broken)
    {
        LogError("Renown Gauntlet on %s plays the stock mission %s: %s", g_CurrentMap, stockMission, reason);
        return;
    }
    LogMessage("Renown Gauntlet on %s plays the stock mission %s: %s", g_CurrentMap, stockMission, reason);
}

// From LockRenownGauntletSquad: wave 1 starts with what is loaded now, and
// its seed is the run's.
void LockRenownGauntletMission()
{
    char loaded[RENOWN_MAX_RUN_MISSION];
    ReadRenownLoadedGauntletMission(loaded, sizeof(loaded), g_GauntletRunSeed, sizeof(g_GauntletRunSeed));
    if (g_GauntletMissionStage != GauntletMission_Settled)
    {
        g_GauntletMissionSerial++;
        g_GauntletMissionStage = GauntletMission_Settled;
        LogMessage("Renown Gauntlet on %s: wave 1 started before a new mission was loaded, seed %s", g_CurrentMap, g_GauntletRunSeed[0] != '\0' ? g_GauntletRunSeed : "none (the stock mission)");
    }
    if (g_GauntletRunSeed[0] != '\0')
    {
        char text[16];
        FormatRenownGauntletSeed(g_GauntletRunSeed, text, sizeof(text));
        RenownChatAll("This {value}Gauntlet{reset} has the seed {value}%s{reset}", text);
    }
}

// For the run's sync: false for a stock mission or before wave 1.
bool GetRenownGauntletRunSeed(char[] seed, int maxlen)
{
    strcopy(seed, maxlen, g_GauntletRunSeed);
    return seed[0] != '\0';
}

// For the HUD before wave 1: "XXXX-XXXX" once the mission is loaded.
bool GetRenownGauntletNextSeed(char[] text, int maxlen)
{
    if (g_GauntletMissionStage != GauntletMission_Settled || g_GauntletMissionSeed[0] == '\0')
    {
        text[0] = '\0';
        return false;
    }
    FormatRenownGauntletSeed(g_GauntletMissionSeed, text, maxlen);
    return true;
}

// ---- Asking for one ---------------------------------------------------------

bool IsRenownGauntletMercHere()
{
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client) && GetClientTeam(client) == RenownMercTeam())
        {
            return true;
        }
    }
    return false;
}

// The squad the mission is rolled for: every merc on the server or still
// loading in, and those the queue sent who are not connected yet.
int CountRenownGauntletMissionMercs()
{
    int mercs = CountRenownPlaylistHumans() + CountRenownInboundMissing();
    if (mercs < 1)
    {
        return 1;
    }
    return mercs > RENOWN_GAUNTLET_SQUAD_MAX ? RENOWN_GAUNTLET_SQUAD_MAX : mercs;
}

// From TickRenownGauntlet, four times a second.
void TickRenownGauntletMission()
{
    if (g_GauntletMissionStage == GauntletMission_Settled || g_GauntletLocked)
    {
        return;
    }
    float now = GetEngineTime();
    if (g_GauntletMissionStage == GauntletMission_Asked)
    {
        if (now >= g_GauntletMissionAt)
        {
            KeepRenownGauntletStockMission("the Renown API did not answer in time");
        }
        return;
    }
    if (g_GauntletMissionStage == GauntletMission_Loading)
    {
        TickRenownGauntletMissionLoad(now);
        return;
    }
    if (g_RenownAotRuntime || !IsMvMMap() || g_PlaylistRotationStage != Rotation_Idle || IsRenownMvmWaveRunning() || !IsRenownGauntletMercHere())
    {
        g_GauntletMissionAt = 0.0;
        return;
    }
    if (g_GauntletMissionAt <= 0.0)
    {
        g_GauntletMissionAt = now + RENOWN_GAUNTLET_MISSION_SETTLE;
        return;
    }
    if (now < g_GauntletMissionAt)
    {
        return;
    }
    if (!g_CvarGauntletGenerated.BoolValue)
    {
        KeepRenownGauntletStockMission("renown_gauntlet_generated is 0");
        return;
    }
    AskRenownGauntletMission();
}

// TF2 has the mission once the objective resource names it.
void TickRenownGauntletMissionLoad(float now)
{
    char loaded[RENOWN_MAX_RUN_MISSION], seed[RENOWN_GAUNTLET_SEED_LENGTH + 1];
    if (!ReadRenownLoadedGauntletMission(loaded, sizeof(loaded), seed, sizeof(seed)) || !StrEqual(seed, g_GauntletMissionSeed))
    {
        if (now >= g_GauntletMissionAt)
        {
            KeepRenownGauntletStockMission("TF2 did not load the generated mission", true);
        }
        return;
    }
    g_GauntletMissionStage = GauntletMission_Settled;
    char stockMission[RENOWN_MAX_RUN_MISSION], text[16];
    g_CvarGauntletStock.GetString(stockMission, sizeof(stockMission));
    FormatRenownGauntletSeed(seed, text, sizeof(text));
    RenownTrace("gauntlet_mission", "seed=%s file=%s mission=%s mercs=%d", seed, loaded, stockMission, g_GauntletMissionMercs);
    LogMessage("Renown Gauntlet on %s plays a generated mission, seed %s, for %d mercs, as %s", g_CurrentMap, text, g_GauntletMissionMercs, stockMission);
    RenownChatAll("New {value}Gauntlet{reset} mission, seed {value}%s{reset}", text);
}

// The answer is in `temp`: checked, moved in place and loaded.
void TakeRenownGauntletMission(const char[] temp, int status, const char[] error)
{
    char reason[128];
    if (status == 422)
    {
        KeepRenownGauntletStockMission("generated missions do not cover this map");
        return;
    }
    if (status != 200 || error[0] != '\0')
    {
        FormatEx(reason, sizeof(reason), "the Renown API sent none (HTTP %d%s%s)", status, error[0] != '\0' ? ", " : "", error);
        KeepRenownGauntletStockMission(reason);
        return;
    }
    if (IsRenownMvmWaveRunning())
    {
        KeepRenownGauntletStockMission("wave 1 started before the answer came");
        return;
    }
    char map[64], seed[RENOWN_GAUNTLET_SEED_LENGTH + 1], name[RENOWN_MAX_RUN_MISSION];
    GetRenownPlaylistQueryMap(map, sizeof(map));
    if (!CheckRenownGauntletMissionFile(temp, map, seed, sizeof(seed)))
    {
        KeepRenownGauntletStockMission("the generated mission is not whole", true);
        return;
    }
    FormatRenownGauntletMissionName(map, seed, name, sizeof(name));
    if (!MoveRenownGauntletMission(temp, name))
    {
        KeepRenownGauntletStockMission("the generated mission could not be written", true);
        return;
    }
    // The stock name first: once a generated one is loaded, it is read
    // through the cvar this sets.
    char stockMission[RENOWN_MAX_RUN_MISSION];
    GetRenownGauntletStockMission(stockMission, sizeof(stockMission));
    g_CvarGauntletStock.SetString(stockMission);
    strcopy(g_GauntletMissionFile, sizeof(g_GauntletMissionFile), name);
    strcopy(g_GauntletMissionSeed, sizeof(g_GauntletMissionSeed), seed);
    g_GauntletMissionStage = GauntletMission_Loading;
    g_GauntletMissionAt = GetEngineTime() + RENOWN_GAUNTLET_MISSION_LOAD;
    if (!LoadRenownGauntletMission(stockMission))
    {
        KeepRenownGauntletStockMission("the generated mission could not be loaded", true);
    }
}

#if defined _ripext_included_
void AskRenownGauntletMission()
{
    char base[256], map[64];
    GetRenownPlaylistQueryMap(map, sizeof(map));
    if (map[0] == '\0' || GetExtensionFileStatus("rip.ext") != 1 || !GetRenownApiBase(base, sizeof(base)))
    {
        KeepRenownGauntletStockMission("this server cannot ask the Renown API");
        return;
    }
    if (!DirExists("scripts/population"))
    {
        CreateDirectory("scripts/population", FPERM_U_READ | FPERM_U_WRITE | FPERM_U_EXEC | FPERM_G_READ | FPERM_G_EXEC | FPERM_O_READ | FPERM_O_EXEC);
    }
    char url[384], stockMission[RENOWN_MAX_RUN_MISSION], temp[PLATFORM_MAX_PATH];
    FormatEx(url, sizeof(url), "%s/api/renown/gauntlet/mission.pop", base);
    GetRenownGauntletStockMission(stockMission, sizeof(stockMission));
    g_GauntletMissionMercs = CountRenownGauntletMissionMercs();
    g_GauntletMissionSerial++;
    FormatRenownGauntletMissionTemp(g_GauntletMissionSerial, temp, sizeof(temp));
    HTTPRequest request = new HTTPRequest(url);
    request.SetHeader("Accept", "text/plain");
    request.ConnectTimeout = 5;
    request.Timeout = 10;
    request.AppendQueryParam("map", "%s", map);
    request.AppendQueryParam("mission", "%s", stockMission);
    request.AppendQueryParam("mercs", "%d", g_GauntletMissionMercs);
    // Before the call: it can answer at once.
    g_GauntletMissionStage = GauntletMission_Asked;
    g_GauntletMissionAt = GetEngineTime() + RENOWN_GAUNTLET_MISSION_WAIT;
    RenownTrace("gauntlet_mission_ask", "map=%s mission=%s mercs=%d", map, stockMission, g_GauntletMissionMercs);
    request.DownloadFile(temp, OnRenownGauntletMissionFetched, g_GauntletMissionSerial);
}

public void OnRenownGauntletMissionFetched(HTTPStatus status, any serial, const char[] error)
{
    char temp[PLATFORM_MAX_PATH];
    FormatRenownGauntletMissionTemp(serial, temp, sizeof(temp));
    if (serial == g_GauntletMissionSerial && g_GauntletMissionStage == GauntletMission_Asked && !g_GauntletLocked)
    {
        TakeRenownGauntletMission(temp, view_as<int>(status), error);
    }
    if (FileExists(temp))
    {
        DeleteFile(temp);
    }
}
#else
void AskRenownGauntletMission()
{
    KeepRenownGauntletStockMission("this plugin was built without REST in Pawn");
}
#endif
