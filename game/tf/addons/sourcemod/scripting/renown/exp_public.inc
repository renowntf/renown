#if defined _RENOWN_EXP_PUBLIC_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_PUBLIC_INCLUDED

// Free-for-all Expeditions, two options an operator sets apart:
//   - renown_expedition_public: the server is listed in the server browser
//     as "Renown" with the tags renown and expedition and no password. Other
//     modes get the hostname, tags and password back as they were.
//   - renown_expedition_dropin: a merc who joins goes straight onto RED and
//     spawns as soon as they have a class, mid-wave included; nothing waits
//     for anyone to ready. It does not need public, so a server that keeps
//     a password (a test server) still takes mercs mid-wave.
// A private server (private_server.inc) keeps its own rules for both.

#define RENOWN_EXP_TAGS "renown,expedition"

ConVar g_CvarExpPublic;
ConVar g_CvarExpDropIn;

bool g_ExpPublicSaved;
char g_ExpHostnameBefore[256];
char g_ExpTagsBefore[256];
char g_ExpPasswordBefore[128];
// The connection each slot was put on RED for, and whether it spawned since.
int g_ExpJoinUserId[MAXPLAYERS + 1];
bool g_ExpJoinSpawned[MAXPLAYERS + 1];
// The slots warning is logged once a map.
bool g_ExpSlotsWarned;

void CreateRenownExpeditionPublicConVars()
{
    g_CvarExpPublic = CreateConVar("renown_expedition_public", "1", "Expeditions list the server as public: browser name Renown, renown and expedition tags, no password", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarExpDropIn = CreateConVar("renown_expedition_dropin", "1", "Expeditions take mercs at any time: a new merc joins RED and spawns mid-wave. Works with a server password", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    CreateRenownExpeditionSpawnConVars();
    CreateRenownMercSpawnConVars();
    InitRenownExpeditionTanks();
    CreateRenownStageDoorHooks();
}

// The server browser listing: hostname, tags, no password.
bool IsRenownExpeditionPublic()
{
    return g_Mode == Mode_Expedition && g_CvarExpPublic != null && g_CvarExpPublic.BoolValue && !g_RenownPrivate;
}

// Drop-in: new mercs join RED and spawn at once, with or without public.
bool IsRenownExpeditionDropIn()
{
    return g_Mode == Mode_Expedition && g_CvarExpDropIn != null && g_CvarExpDropIn.BoolValue && !g_RenownPrivate;
}

void CopyRenownCvar(const char[] name, char[] value, int maxlen)
{
    ConVar cvar = FindConVar(name);
    value[0] = '\0';
    if (cvar != null)
    {
        cvar.GetString(value, maxlen);
    }
}

void SetRenownCvarString(const char[] name, const char[] value)
{
    ConVar cvar = FindConVar(name);
    if (cvar != null)
    {
        cvar.SetString(value);
    }
}

// sv_tags with renown and expedition added to what the operator set.
void BuildRenownExpeditionTags(const char[] before, char[] tags, int maxlen)
{
    strcopy(tags, maxlen, before);
    char wanted[2][16] = { "renown", "expedition" };
    for (int index = 0; index < sizeof(wanted); index++)
    {
        if (StrContains(tags, wanted[index], false) != -1)
        {
            continue;
        }
        if (tags[0] != '\0')
        {
            StrCat(tags, maxlen, ",");
        }
        StrCat(tags, maxlen, wanted[index]);
    }
}

// Map start, configs and every heartbeat answer (private can change), from
// ApplyRenownExpeditionMode, which sets the Expedition limits after it.
void ApplyRenownExpeditionPublic()
{
    if (!IsRenownExpeditionPublic())
    {
        RestoreRenownExpeditionPublic();
        return;
    }
    if (!g_ExpPublicSaved)
    {
        CopyRenownCvar("hostname", g_ExpHostnameBefore, sizeof(g_ExpHostnameBefore));
        CopyRenownCvar("sv_tags", g_ExpTagsBefore, sizeof(g_ExpTagsBefore));
        CopyRenownCvar("sv_password", g_ExpPasswordBefore, sizeof(g_ExpPasswordBefore));
        g_ExpPublicSaved = true;
    }
    char tags[256];
    BuildRenownExpeditionTags(g_ExpTagsBefore, tags, sizeof(tags));
    // With renown_region set the name is server_browser.inc's.
    if (!RenownBrowserNamesServer())
    {
        SetRenownCvarString("hostname", "Renown");
    }
    SetRenownCvarString("sv_tags", tags);
    SetRenownCvarString("sv_password", "");
}

void RestoreRenownExpeditionPublic()
{
    if (!g_ExpPublicSaved)
    {
        return;
    }
    if (!RenownBrowserNamesServer())
    {
        SetRenownCvarString("hostname", g_ExpHostnameBefore);
    }
    SetRenownCvarString("sv_tags", g_ExpTagsBefore);
    SetRenownCvarString("sv_password", g_ExpPasswordBefore);
    g_ExpPublicSaved = false;
}

// RED holds every merc the server takes. Mercs, TF2's robots and two spare
// slots must fit the player slots; when they do not, the merc cap gives way.
void ApplyRenownExpeditionLimits()
{
    int wanted = g_CvarExpMaxMercs.IntValue;
    // A Gauntlet squad is a party of one to six (gauntlet_squad.inc).
    wanted = LimitRenownGauntletSquad(wanted);
    // A playlist window without Big Squad: a stock team of 6 (playlist_modifiers.inc).
    wanted = LimitRenownPlaylistSquad(wanted);
    int mercs = RenownExpeditionMercCap(wanted, GetRenownTf2RobotLimit(), MaxClients);
    if (g_CvarMvmDefenders != null)
    {
        SetConVarInt(g_CvarMvmDefenders, mercs);
    }
    SetRenownMaxMercs(mercs);
    int needed = wanted + GetRenownTf2RobotLimit() + 2;
    if (needed > MaxClients && !g_ExpSlotsWarned)
    {
        g_ExpSlotsWarned = true;
        LogError("Renown Expedition: %d mercs + %d robots + 2 spare need %d player slots, the server has %d. It takes %d mercs. Launch with -unrestricted_maxplayers +maxplayers %d.", wanted, GetRenownTf2RobotLimit(), needed, MaxClients, mercs, needed);
    }
}

// A merc who is back on RED from spectator spawns as a new one does
// (no_respawn_leavers.inc).
void RespawnRenownExpeditionJoin(int client)
{
    g_ExpJoinSpawned[client] = false;
}

// Every rules tick with drop-in on: a new connection goes onto RED, and a
// merc with a class who has not spawned yet spawns now, mid-wave or not.
void TickRenownExpeditionJoins()
{
    if (!IsRenownExpeditionDropIn() || !IsRenownMvmRuntime())
    {
        return;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        // A full Gauntlet squad keeps anyone else in spectator.
        if (!IsRenownPlayer(client) || HoldRenownGauntletJoin(client))
        {
            continue;
        }
        int userId = GetClientUserId(client);
        if (g_ExpJoinUserId[client] != userId)
        {
            g_ExpJoinUserId[client] = userId;
            g_ExpJoinSpawned[client] = false;
            if (GetClientTeam(client) != view_as<int>(TFTeam_Red))
            {
                ChangeClientTeam(client, view_as<int>(TFTeam_Red));
                if (!IsFakeClient(client))
                {
                    ShowVGUIPanel(client, "class_red");
                }
                RenownTrace("exp_join_red", "client=%d", client);
            }
            continue;
        }
        if (g_ExpJoinSpawned[client] || GetClientTeam(client) != view_as<int>(TFTeam_Red))
        {
            continue;
        }
        if (IsPlayerAlive(client))
        {
            g_ExpJoinSpawned[client] = true;
            continue;
        }
        // One who left while down stays down (no_respawn_leavers.inc).
        if (TF2_GetPlayerClass(client) != TFClass_Unknown && !IsRenownLeaverHeld(client))
        {
            TF2_RespawnPlayer(client);
            g_ExpJoinSpawned[client] = IsPlayerAlive(client);
            RenownTrace("exp_join_spawn", "client=%d alive=%d wave_running=%d", client, g_ExpJoinSpawned[client], g_LiveWaveRunning);
        }
    }
}
