#if defined _RENOWN_NAVGEN_INCLUDED
    #endinput
#endif
#define _RENOWN_NAVGEN_INCLUDED

// TF2's bots and Defender Bots search routes without mixing their notes.
#include "renown/nav_marker.inc"

ConVar g_CvarRenownNavGenAllowPlayers;
ConVar g_CvarRenownNavGenAuto;
ConVar g_CvarRenownNavGenKickPlayers;
ArrayList g_RenownNavQueue;
int g_RenownNavCursor;
int g_RenownNavAttempts;
bool g_RenownNavActive;
bool g_RenownNavCommandIssued;
bool g_RenownNavPreviousCheats;
char g_RenownNavCurrent[PLATFORM_MAX_PATH];

void CreateRenownNavGenConVars()
{
    SeparateRenownNavMarker();
    g_CvarRenownNavGenAllowPlayers = CreateConVar("renown_navgen_allow_players", "0", "Allow missing-nav generation while human players are connected.", FCVAR_PROTECTED, true, 0.0, true, 1.0);
    g_CvarRenownNavGenAuto = CreateConVar("renown_navgen_auto", "0", "Do not automatically generate navigation meshes. Use sm_renown_generate_missing_navs explicitly.", FCVAR_PROTECTED, true, 0.0, true, 1.0);
    g_CvarRenownNavGenKickPlayers = CreateConVar("renown_navgen_kick_players", "0", "Kick human players before an explicitly requested missing-nav generation run.", FCVAR_PROTECTED, true, 0.0, true, 1.0);
    // No AutoExecConfig here: it writes every setting of the plugin into its
    // file, not only these three, and runs that at each map start. The old
    // renown_navgen.cfg held new defaults back that way (#394). Servers set
    // these in renown.cfg (modes.inc).
}

void RegisterRenownNavCommands()
{
    RegAdminCmd("sm_renown_generate_missing_navs", CommandRenownGenerateMissingNavs, ADMFLAG_ROOT, "Generate missing TF2 navigation meshes one map at a time.");
    RegAdminCmd("sm_renown_navgen_status", CommandRenownNavGenStatus, ADMFLAG_ROOT, "Show Renown navigation mesh generation status.");
}

bool RenownNavHasFile(const char[] map)
{
    char path[PLATFORM_MAX_PATH];
    FormatEx(path, sizeof(path), "maps/%s.nav", map);
    return FileExists(path);
}

int RenownNavHumanCount()
{
    int count;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsClientInGame(client) && !IsFakeClient(client))
        {
            count++;
        }
    }
    return count;
}

void RenownNavClearQueue()
{
    delete g_RenownNavQueue;
    g_RenownNavQueue = new ArrayList(ByteCountToCells(PLATFORM_MAX_PATH));
    g_RenownNavCursor = 0;
    g_RenownNavAttempts = 0;
    g_RenownNavCommandIssued = false;
    g_RenownNavCurrent[0] = '\0';
}

void RenownNavScanDirectory(const char[] directory, const char[] prefix)
{
	DirectoryListing maps = OpenDirectory(directory);
	if (maps == null)
	{
		return;
	}

	char entry[PLATFORM_MAX_PATH];
	FileType type;
	while (maps.GetNext(entry, sizeof(entry), type))
	{
		if (type == FileType_Directory)
		{
			char nestedDirectory[PLATFORM_MAX_PATH], nestedPrefix[PLATFORM_MAX_PATH];
			FormatEx(nestedDirectory, sizeof(nestedDirectory), "%s/%s", directory, entry);
			if (prefix[0] == '\0')
			{
				strcopy(nestedPrefix, sizeof(nestedPrefix), entry);
			}
			else
			{
				FormatEx(nestedPrefix, sizeof(nestedPrefix), "%s/%s", prefix, entry);
			}
			RenownNavScanDirectory(nestedDirectory, nestedPrefix);
			continue;
		}
		if (type != FileType_File || strlen(entry) < 4 || StrContains(entry, ".bsp", false) != strlen(entry) - 4)
		{
			continue;
		}
		entry[strlen(entry) - 4] = '\0';
		char map[PLATFORM_MAX_PATH];
		if (prefix[0] == '\0')
		{
			strcopy(map, sizeof(map), entry);
		}
		else
		{
			FormatEx(map, sizeof(map), "%s/%s", prefix, entry);
		}
		if (!RenownNavHasFile(map))
		{
			g_RenownNavQueue.PushString(map);
		}
	}
	delete maps;
}

bool RenownNavQueueMaps()
{
	RenownNavClearQueue();
	RenownNavScanDirectory("maps", "");
	return true;
}

void RenownNavRestoreEngineSettings()
{
    ConVar cheats = FindConVar("sv_cheats");
    if (cheats != null)
    {
        cheats.BoolValue = g_RenownNavPreviousCheats;
    }
    ConVar quicksave = FindConVar("nav_quicksave");
    if (quicksave != null)
    {
        quicksave.IntValue = 0;
    }
}

void RenownNavFinishCurrent(bool generated)
{
    if (generated)
    {
        LogMessage("Renown nav generation saved %s.nav", g_RenownNavCurrent);
    }
    else
    {
        LogError("Renown nav generation did not produce %s.nav; skipping it", g_RenownNavCurrent);
    }
    RenownNavRestoreEngineSettings();
    g_RenownNavCommandIssued = false;
    g_RenownNavAttempts = 0;
    g_RenownNavCurrent[0] = '\0';
    g_RenownNavCursor++;
    CreateTimer(1.0, TimerRenownNavNext, _, TIMER_FLAG_NO_MAPCHANGE);
}

public Action TimerRenownNavNext(Handle timer)
{
    if (!g_RenownNavActive || g_RenownNavQueue == null)
    {
        return Plugin_Stop;
    }
    RenownNavGenerateNext();
    return Plugin_Stop;
}

public Action TimerRenownNavCheck(Handle timer)
{
    if (!g_RenownNavActive || g_RenownNavCurrent[0] == '\0')
    {
        return Plugin_Stop;
    }
    if (RenownNavHasFile(g_RenownNavCurrent))
    {
        RenownNavFinishCurrent(true);
        return Plugin_Stop;
    }
    if (!g_RenownNavCommandIssued)
    {
        RenownNavGenerateNext();
        return Plugin_Stop;
    }
    if (g_RenownNavAttempts >= 2)
    {
        RenownNavFinishCurrent(false);
        return Plugin_Stop;
    }
    g_RenownNavAttempts++;
    CreateTimer(15.0, TimerRenownNavCheck, _, TIMER_FLAG_NO_MAPCHANGE);
    return Plugin_Stop;
}

void RenownNavGenerateNext()
{
    if (!g_RenownNavActive || g_RenownNavQueue == null)
    {
        return;
    }
    if (g_RenownNavCursor >= g_RenownNavQueue.Length)
    {
        g_RenownNavActive = false;
        RenownNavRestoreEngineSettings();
        LogMessage("Renown missing-nav generation completed");
        return;
    }

    char target[PLATFORM_MAX_PATH], current[PLATFORM_MAX_PATH];
    g_RenownNavQueue.GetString(g_RenownNavCursor, target, sizeof(target));
    GetCurrentMap(current, sizeof(current));
    if (!StrEqual(target, current, false))
    {
        LogMessage("Renown nav generation changing map to %s", target);
        ServerCommand("changelevel %s", target);
        return;
    }

    if (RenownNavHasFile(target))
    {
        strcopy(g_RenownNavCurrent, sizeof(g_RenownNavCurrent), target);
        RenownNavFinishCurrent(true);
        return;
    }

    if (g_RenownNavCommandIssued)
    {
        return;
    }
    strcopy(g_RenownNavCurrent, sizeof(g_RenownNavCurrent), target);
    g_RenownNavCommandIssued = true;
    g_RenownNavAttempts++;
    ConVar cheats = FindConVar("sv_cheats");
    if (cheats != null)
    {
        g_RenownNavPreviousCheats = cheats.BoolValue;
        cheats.BoolValue = true;
    }
    ConVar quicksave = FindConVar("nav_quicksave");
    if (quicksave != null)
    {
        quicksave.IntValue = 1;
    }
    LogMessage("Renown nav generation starting for %s; the server will reload this map when the engine finishes", target);
    ServerCommand("nav_generate");
    CreateTimer(15.0, TimerRenownNavCheck, _, TIMER_FLAG_NO_MAPCHANGE);
}

public Action TimerRenownNavStart(Handle timer)
{
    if (g_RenownNavActive)
    {
        RenownNavGenerateNext();
    }
    return Plugin_Stop;
}

void RenownNavGenMapStart()
{
	SeparateRenownNavMarker();
	if (!g_RenownNavActive)
	{
		if (!g_CvarRenownNavGenAuto.BoolValue || !RenownNavQueueMaps() || g_RenownNavQueue.Length == 0)
		{
			return;
		}
		g_RenownNavActive = true;
		LogMessage("Renown automatic missing-nav generation enabled; %d map(s) queued", g_RenownNavQueue.Length);
	}
	if (g_RenownNavQueue == null)
	{
		return;
	}
	if (g_RenownNavCommandIssued && g_RenownNavCurrent[0] != '\0')
	{
		CreateTimer(5.0, TimerRenownNavCheck, _, TIMER_FLAG_NO_MAPCHANGE);
	}
	else
	{
		CreateTimer(5.0, TimerRenownNavStart, _, TIMER_FLAG_NO_MAPCHANGE);
	}
}

public Action CommandRenownGenerateMissingNavs(int client, int args)
{
    if (g_RenownNavActive)
    {
        RenownReply(client, "Nav generation is already running");
        return Plugin_Handled;
    }
    if (!RenownNavQueueMaps())
    {
        RenownReply(client, "{error}Could not read the maps folder{reset}");
        return Plugin_Handled;
    }
    int humans = RenownNavHumanCount();
    if (humans > 0 && !g_CvarRenownNavGenAllowPlayers.BoolValue)
    {
        RenownReply(client, "{error}Refused, %d players are on{reset}", humans);
        RenownConsole(client, "Set {cmd}renown_navgen_allow_players 1{reset} or run with an empty server.");
        return Plugin_Handled;
    }
    if (humans > 0 && g_CvarRenownNavGenKickPlayers.BoolValue)
    {
        for (int player = 1; player <= MaxClients; player++)
        {
            if (IsClientInGame(player) && !IsFakeClient(player))
            {
                KickClient(player, "Renown is generating navigation meshes");
            }
        }
    }
    if (g_RenownNavQueue.Length == 0)
    {
        RenownReply(client, "Every map already has a nav");
        return Plugin_Handled;
    }
    g_RenownNavActive = true;
    RenownChatLog(ADMFLAG_GENERIC, "Queued %d missing navigation mesh(es). The server will change maps and reload each map after nav_generate.", g_RenownNavQueue.Length);
    RenownNavGenerateNext();
    return Plugin_Handled;
}

public Action CommandRenownNavGenStatus(int client, int args)
{
    if (!g_RenownNavActive || g_RenownNavQueue == null)
    {
        RenownChatLog(ADMFLAG_GENERIC, "Nav generation is idle");
        return Plugin_Handled;
    }
    RenownChatLog(ADMFLAG_GENERIC, "Nav generation: %d/%d complete; current %s", g_RenownNavCursor, g_RenownNavQueue.Length, g_RenownNavCurrent[0] == '\0' ? "changing map" : g_RenownNavCurrent);
    return Plugin_Handled;
}

void StopRenownNavGeneration()
{
	if (g_RenownNavActive || g_RenownNavCommandIssued)
	{
		RenownNavRestoreEngineSettings();
	}
	g_RenownNavActive = false;
	g_RenownNavCommandIssued = false;
	delete g_RenownNavQueue;
}
