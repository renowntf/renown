// Watches a map change for tools/reload-check.sh (#351). Never on a live
// server: it is compiled on the test machine and is in no release.
//
// It says in the console what the check cannot see from outside: that the map
// really changed, which plugins SourceMod unloaded and when, and how many
// helper bots Defender Bots had taken over. That plugin hooks a bot's
// functions first and then gives it a new name, so a helper bot without the
// name it was added with is a hooked one.
#include <sourcemod>
#include <sdktools>

#pragma semicolon 1
#pragma newdecls required

public Plugin myinfo =
{
	name = "Reload probe",
	author = "Renown",
	description = "Reports map changes and plugin unloads to the reload check",
	version = "1",
	url = "https://renown.tf"
};

public void OnPluginStart()
{
	RegServerCmd("reload_probe_merc", Command_Merc, "Adds a stand-in for a player on RED");
	RegServerCmd("reload_probe_say", Command_Say, "Reports who is on");
}

public void OnMapStart()
{
	char map[PLATFORM_MAX_PATH];
	GetCurrentMap(map, sizeof(map));
	PrintToServer("probe: map start %s", map);
}

public void OnMapEnd()
{
	Report("map end");
}

public void OnNotifyPluginUnloaded(Handle plugin)
{
	char file[PLATFORM_MAX_PATH];
	GetPluginFilename(plugin, file, sizeof(file));
	PrintToServer("probe: unloaded %s", file);
}

Action Command_Merc(int args)
{
	int merc = CreateFakeClient("Reload Check Merc");
	if (merc > 0)
	{
		ChangeClientTeam(merc, 2);
		FakeClientCommand(merc, "joinclass soldier");
	}
	PrintToServer("probe: stand-in %s", merc > 0 ? "on" : "FAILED");
	return Plugin_Handled;
}

Action Command_Say(int args)
{
	Report("now");
	return Plugin_Handled;
}

void Report(const char[] when)
{
	char name[MAX_NAME_LENGTH], type[64];
	int hooked, waiting, standIns, robots;
	for (int client = 1; client <= MaxClients; client++)
	{
		if (!IsClientInGame(client) || !IsFakeClient(client))
			continue;
		GetClientName(client, name, sizeof(name));
		GetEntityClassname(client, type, sizeof(type));
		if (StrEqual(name, "Reload Check Merc"))
			standIns++;
		else if (GetClientTeam(client) != 2)
			robots++;
		else if (StrContains(name, "TFBOT_") != -1)
			waiting++;
		else
			hooked++;
	}
	PrintToServer("probe: %s: %d hooked helper bots, %d not hooked, %d stand-in, %d other bots (%s)", when, hooked, waiting, standIns, robots, type);
}
