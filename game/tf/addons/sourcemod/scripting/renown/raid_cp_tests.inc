#if defined _RENOWN_RAID_CP_TESTS_INCLUDED
    #endinput
#endif
#define _RENOWN_RAID_CP_TESTS_INCLUDED

// The raid on TF2's own control points (raid_cp.inc, #99), on the map that
// is up:
//   - Every planned point becomes a team_control_point with the hologram,
//     under one master, and the objective resource tells the HUD about them.
//   - Only the live point gets a capture area, linked to its point.
//   - RED's capture output reaches the raid; a capture of another point
//     does not.
//   - The drain time is set while the points stand and put back after, and
//     taking them away empties the HUD's icons.
// Included from tests.inc.

public void RenownTest_RaidRealControlPoints()
{
    int resource = FindEntityByClassname(-1, "tf_objective_resource");
    AssertTrue("the map has TF2's objective resource", resource != -1);
    if (resource == -1)
    {
        return;
    }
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

    bool built = BuildRenownRaidControlPoints();
    AssertTrue("three of TF2's control points and their master spawn", built && AreRenownRaidControlPointsUp());
    AssertEq("the objective resource counts them for the HUD", GetEntProp(resource, Prop_Send, "m_iNumControlPoints"), 3);
    char model[PLATFORM_MAX_PATH], name[8];
    int point = EntRefToEntIndex(g_RaidCps[1]);
    if (point != -1)
    {
        GetEntPropString(point, Prop_Data, "m_ModelName", model, sizeof(model));
        GetEntPropString(point, Prop_Data, "m_iszPrintName", name, sizeof(name));
    }
    AssertTrue("the point shows TF2's hologram", StrEqual(model, RENOWN_RAID_HOLOGRAM));
    AssertTrue("the second point is B", StrEqual(name, "B"));
    AssertEq("the points start neutral", point != -1 ? GetEntProp(point, Prop_Send, "m_iTeamNum") : -1, 0);
    AssertTrue("the base under each point stands", EntRefToEntIndex(g_RaidBases[2]) != INVALID_ENT_REFERENCE);
    AssertTrue("an empty point drains in renown_raid_decay_seconds", FloatAbs(GetConVarFloat(decay) - GetConVarFloat(g_CvarRaidDecaySeconds)) < 0.01);

    bool opened = OpenRenownRaidArea();
    int area = EntRefToEntIndex(g_RaidArea);
    AssertTrue("the live point gets a capture area", opened && area != INVALID_ENT_REFERENCE);
    AssertTrue("TF2 knows RED's capture time of point A", GetEntPropFloat(resource, Prop_Send, "m_flTeamCapTime", 2) > 0.0);
    AssertTrue("point A is no RED capture yet", ReadRenownRaidCapProgress(0) == 0.0);

    // RED's capture output, as TF2 fires it.
    g_RaidActive = true;
    g_RaidReal = true;
    g_RaidCapturedPending = -1;
    FireEntityOutput(EntRefToEntIndex(g_RaidCps[0]), "OnCapTeam1", -1, 0.0);
    AssertEq("RED's capture of point A reaches the raid", g_RaidCapturedPending, 0);
    g_RaidActive = false;
    g_RaidCapturedPending = -1;
    FireEntityOutput(EntRefToEntIndex(g_RaidCps[0]), "OnCapTeam1", -1, 0.0);
    AssertEq("no raid running: a capture changes nothing", g_RaidCapturedPending, -1);

    RemoveRenownRaidControlPoints();
    AssertEq("taking them away empties the HUD's icons", GetEntProp(resource, Prop_Send, "m_iNumControlPoints"), 0);
    AssertTrue("the drain time is put back", FloatAbs(GetConVarFloat(decay) - decayBefore) < 0.01);
    AssertTrue("nothing of them is left", !AreRenownRaidControlPointsUp() && EntRefToEntIndex(g_RaidArea) == INVALID_ENT_REFERENCE);

    g_RaidPointCount = countBefore;
    g_RaidCurrent = currentBefore;
    g_RaidActive = activeBefore;
    g_RaidReal = realBefore;
}

public void RenownTest_RaidRealCaptureTime()
{
    ConVar capStyle = FindConVar("mp_capstyle");
    int styleBefore = GetConVarInt(capStyle);
    float seconds = GetConVarFloat(g_CvarRaidCaptureSeconds);
    // TF2's own rule: with mp_capstyle 1 one capper needs twice the area's time.
    SetConVarInt(capStyle, 1);
    AssertTrue("capstyle 1: the area takes half, one merc the whole", FloatAbs(GetRenownRaidAreaCapTime() * 2.0 - seconds) < 0.01);
    SetConVarInt(capStyle, 0);
    AssertTrue("capstyle 0: the area takes the whole", FloatAbs(GetRenownRaidAreaCapTime() - seconds) < 0.01);
    SetConVarInt(capStyle, styleBefore);
    AssertTrue("a point takes one merc alone at least 30 seconds", seconds >= 30.0);
}
