#if defined _RENOWN_SELFTEST_COMMANDS_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_COMMANDS_INCLUDED

// AOT self-test: output and the sm_aottest_* commands.
// Included from renown_aot_selftest.sp.

// ---------------------------------------------------------------- output

void Result(const char[] level, const char[] check, const char[] format, any ...)
{
    char detail[512];
    VFormat(detail, sizeof(detail), format, 4);
    char line[768];
    FormatEx(line, sizeof(line), "%s %s %s %s: %s", TAG, level, g_Label[0] != '\0' ? g_Label : g_Map, check, detail);
    PrintToServer("%s", line);
    LogToFileEx(g_LogPath, "%s", line);
    if (StrEqual(level, "PASS"))
    {
        g_MapPass++;
        g_TotalPass++;
    }
    else if (StrEqual(level, "FAIL"))
    {
        g_MapFail++;
        g_TotalFail++;
    }
    else if (StrEqual(level, "WARN"))
    {
        g_MapWarn++;
        g_TotalWarn++;
    }
}

void Info(const char[] format, any ...)
{
    char detail[512];
    VFormat(detail, sizeof(detail), format, 2);
    PrintToServer("%s INFO %s %s", TAG, g_Label[0] != '\0' ? g_Label : g_Map, detail);
    LogToFileEx(g_LogPath, "%s INFO %s %s", TAG, g_Label[0] != '\0' ? g_Label : g_Map, detail);
}

// ---------------------------------------------------------------- commands

public Action Command_Start(int args)
{
    char list[1024];
    if (args >= 1)
    {
        GetCmdArgString(list, sizeof(list));
        StripQuotes(list);
    }
    else
    {
        g_CvarMaps.GetString(list, sizeof(list));
    }

    g_Maps.Clear();
    g_Summary.Clear();
    g_TotalPass = 0;
    g_TotalFail = 0;
    g_TotalWarn = 0;

    char control[64];
    g_CvarControl.GetString(control, sizeof(control));
    TrimString(control);
    if (control[0] != '\0')
    {
        char entry[64];
        FormatEx(entry, sizeof(entry), "!%s", control);
        g_Maps.PushString(entry);
    }

    char parts[24][160];
    int count = ExplodeString(list, ",", parts, sizeof(parts), sizeof(parts[]));
    for (int i = 0; i < count; i++)
    {
        TrimString(parts[i]);
        if (parts[i][0] != '\0')
        {
            g_Maps.PushString(parts[i]);
        }
    }
    if (g_Maps.Length == 0)
    {
        PrintToServer("%s no maps to run", TAG);
        return Plugin_Handled;
    }

    ServerCommand("sv_cheats 1");
    LogToFileEx(g_LogPath, "%s suite started with %d maps", TAG, g_Maps.Length);
    PrintToServer("%s suite started with %d maps", TAG, g_Maps.Length);
    // A test server stays on the LAN with no voice and no uploads
    // (tools/plugin-test-server.ts sets them); the runner shows this line.
    PrintToServer("%s server guard: sv_lan %d, sv_voiceenable %d, sv_allowupload %d", TAG,
        FindConVar("sv_lan").IntValue, FindConVar("sv_voiceenable").IntValue, FindConVar("sv_allowupload").IntValue);
    g_Running = true;
    g_MapIndex = 0;
    ChangeToSuiteMap();
    return Plugin_Handled;
}

public Action Command_Check(int args)
{
    GetCurrentMap(g_Map, sizeof(g_Map));
    g_MapPass = 0;
    g_MapFail = 0;
    g_MapWarn = 0;
    RunStaticChecks();
    PrintToServer("%s %s static: %d pass, %d fail, %d warn", TAG, g_Map, g_MapPass, g_MapFail, g_MapWarn);
    return Plugin_Handled;
}

public Action Command_Stop(int args)
{
    g_Running = false;
    g_State = State_Idle;
    PrintToServer("%s suite stopped", TAG);
    return Plugin_Handled;
}

public Action Command_Summary(int args)
{
    PrintSummary();
    return Plugin_Handled;
}

void PrintSummary()
{
    char line[256];
    PrintToServer("%s ===== summary =====", TAG);
    LogToFileEx(g_LogPath, "%s ===== summary =====", TAG);
    for (int i = 0; i < g_Summary.Length; i++)
    {
        g_Summary.GetString(i, line, sizeof(line));
        PrintToServer("%s %s", TAG, line);
        LogToFileEx(g_LogPath, "%s %s", TAG, line);
    }
    PrintToServer("%s total: %d pass, %d fail, %d warn", TAG, g_TotalPass, g_TotalFail, g_TotalWarn);
    LogToFileEx(g_LogPath, "%s total: %d pass, %d fail, %d warn", TAG, g_TotalPass, g_TotalFail, g_TotalWarn);
}
