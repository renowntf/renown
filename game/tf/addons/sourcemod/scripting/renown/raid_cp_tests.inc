#if defined _RENOWN_RAID_CP_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_CP_TESTS_INCLUDED

// The raid on TF2's own control points (raid_cp.inc, #99), on the map that
// is up:
//   - Every planned point becomes a team_control_point with the hologram,
//     under one master, and the objective resource tells the HUD about them.
//   - Only the live point gets a capture area, linked to its point.
//   - RED's capture output reaches the raid, and only while a raid runs.
//   - The drain time is set while the points stand and put back after, and
//     taking them away empties the HUD's icons.
// Everything is read first and taken away before the checks: a failed check
// ends the test at once.
// Included from tests.inc.

public void RenownTest_RaidRealControlPoints()
{
    int resource = FindEntityByClassname(-1, "tf_objective_resource");
    AssertTrue("the map has TF2's objective resource", resource != -1);
    ConVar decay = FindConVar("mp_capdeteriorate_time");
    float decayBefore = GetConVarFloat(decay);
    int countBefore = g_RaidPointCount;
    int currentBefore = g_RaidCurrent;
    bool activeBefore = g_RaidActive;
    bool realBefore = g_RaidReal;
    g_RaidPointCount = 3;
    g_RaidCurrent = 0;
    for (int index = 0; index < 3; index++)
    {
        g_RaidPoints[index][0] = 400.0 * float(index);
        g_RaidPoints[index][1] = 0.0;
        g_RaidPoints[index][2] = 0.0;
    }

    bool built = BuildRenownRaidControlPoints() && AreRenownRaidControlPointsUp();
    int counted = GetEntProp(resource, Prop_Send, "m_iNumControlPoints");
    char model[PLATFORM_MAX_PATH], name[8];
    int point = EntRefToEntIndex(g_RaidCps[1]);
    int team = -1;
    if (point != -1)
    {
        GetEntPropString(point, Prop_Data, "m_ModelName", model, sizeof(model));
        GetEntPropString(point, Prop_Data, "m_iszPrintName", name, sizeof(name));
        team = GetEntProp(point, Prop_Send, "m_iTeamNum");
    }
    bool base = EntRefToEntIndex(g_RaidBases[2]) != INVALID_ENT_REFERENCE;
    float decaySet = GetConVarFloat(decay);

    bool opened = OpenRenownRaidArea() && EntRefToEntIndex(g_RaidArea) != INVALID_ENT_REFERENCE;
    // TF2 keeps this array by team, then point: point + team * 8.
    float capTime = GetEntPropFloat(resource, Prop_Send, "m_flTeamCapTime", 0 + view_as<int>(TFTeam_Red) * 8);
    float progress = ReadRenownRaidCapProgress(0);

    // RED's capture output, as TF2 fires it.
    g_RaidActive = true;
    g_RaidReal = true;
    g_RaidCapturedPending = -1;
    FireEntityOutput(EntRefToEntIndex(g_RaidCps[0]), "OnCapTeam1", -1, 0.0);
    int pendingRunning = g_RaidCapturedPending;
    g_RaidActive = false;
    g_RaidCapturedPending = -1;
    FireEntityOutput(EntRefToEntIndex(g_RaidCps[0]), "OnCapTeam1", -1, 0.0);
    int pendingStopped = g_RaidCapturedPending;

    RemoveRenownRaidControlPoints();
    int countedAfter = GetEntProp(resource, Prop_Send, "m_iNumControlPoints");
    float decayAfter = GetConVarFloat(decay);
    bool gone = !AreRenownRaidControlPointsUp() && EntRefToEntIndex(g_RaidArea) == INVALID_ENT_REFERENCE;
    g_RaidPointCount = countBefore;
    g_RaidCurrent = currentBefore;
    g_RaidActive = activeBefore;
    g_RaidReal = realBefore;
    PrintToServer("%s raid real points on %s: built %d, counted %d, model %s, name %s, team %d, area %d, cap time %.1f", RENOWN_TEST_TAG, g_CurrentMap, built, counted, model, name, team, opened, capTime);

    AssertTrue("three of TF2's control points and their master spawn", built);
    AssertEq("the objective resource counts them for the HUD", counted, 3);
    AssertTrue("the point shows TF2's hologram", StrEqual(model, RENOWN_RAID_HOLOGRAM));
    AssertTrue("the second point is B", StrEqual(name, "B"));
    AssertEq("the points start neutral", team, 0);
    AssertTrue("the base under each point stands", base);
    AssertTrue("an empty point drains in renown_raid_decay_seconds", FloatAbs(decaySet - GetConVarFloat(g_CvarRaidDecaySeconds)) < 0.01);
    AssertTrue("the live point gets a capture area", opened);
    AssertTrue("TF2 knows RED's capture time of point A", capTime > 0.0);
    AssertTrue("point A is no RED capture yet", progress == 0.0);
    AssertEq("RED's capture of point A reaches the raid", pendingRunning, 0);
    AssertEq("no raid running: a capture changes nothing", pendingStopped, -1);
    AssertEq("taking them away empties the HUD's icons", countedAfter, 0);
    AssertTrue("the drain time is put back", FloatAbs(decayAfter - decayBefore) < 0.01);
    AssertTrue("nothing of them is left", gone);
}

public void RenownTest_RaidRealCaptureTime()
{
    ConVar capStyle = FindConVar("mp_capstyle");
    int styleBefore = GetConVarInt(capStyle);
    float seconds = GetConVarFloat(g_CvarRaidCaptureSeconds);
    // TF2's own rule: with mp_capstyle 1 one capper needs twice the area's time.
    SetConVarInt(capStyle, 1);
    float scaled = GetRenownRaidAreaCapTime();
    SetConVarInt(capStyle, 0);
    float flat = GetRenownRaidAreaCapTime();
    SetConVarInt(capStyle, styleBefore);
    // The default, as a server's own config may set another.
    char fallback[16];
    GetConVarDefault(g_CvarRaidCaptureSeconds, fallback, sizeof(fallback));
    AssertTrue("capstyle 1: the area takes half, one merc the whole", FloatAbs(scaled * 2.0 - seconds) < 0.01);
    AssertTrue("capstyle 0: the area takes the whole", FloatAbs(flat - seconds) < 0.01);
    AssertTrue("a point takes one merc alone 40 seconds by default", StringToFloat(fallback) == 40.0);
}
