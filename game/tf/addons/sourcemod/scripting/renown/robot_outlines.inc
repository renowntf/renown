#if defined _RENOWN_ROBOT_OUTLINES_INCLUDED
    #endinput
#endif
#define _RENOWN_ROBOT_OUTLINES_INCLUDED

// No outline on robots and other enemies (renowntf/renown#254). Renown gives
// them none, but TF2 outlines a Tank and may outline a boss by itself, so once
// a second the ones that have an outline lose it. The mercs keep theirs
// (teammate_glow.inc), and so does what is meant to be seen through walls: the
// bomb, the Civilian, the Courier, the Engineers of a side quest and pickups.
//
// Included from last_robots.inc, whose timer calls it.

ConVar g_CvarRobotOutlines;

// TF2's own enemies that are not players.
char g_RenownOutlineClassnames[][] = { "tank_boss", "headless_hatman", "eyeball_boss", "merasmus", "tf_zombie" };

void InitRenownRobotOutlines()
{
    g_CvarRobotOutlines = CreateConVar("renown_robot_outlines", "0", "Outlines on robots, Tanks and bosses: 0 takes them off, 1 leaves TF2's own", _, true, 0.0, true, 1.0);
}

void HideRenownRobotOutlines()
{
    if (g_CvarRobotOutlines.BoolValue)
    {
        return;
    }
    int mercTeam = RenownMercTeam();
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownRobotClient(client))
        {
            HideRenownEnemyOutline(client, mercTeam);
        }
    }
    for (int index = 0; index < sizeof(g_RenownOutlineClassnames); index++)
    {
        int entity = -1;
        while ((entity = FindEntityByClassname(entity, g_RenownOutlineClassnames[index])) != -1)
        {
            HideRenownEnemyOutline(entity, mercTeam);
        }
    }
}

// True when it had an outline and lost it. An entity on the mercs' team keeps
// it: the Tank drives for them on an Attack mission.
bool HideRenownEnemyOutline(int entity, int mercTeam)
{
    if (!HasEntProp(entity, Prop_Send, "m_bGlowEnabled") || GetEntProp(entity, Prop_Send, "m_bGlowEnabled") == 0)
    {
        return false;
    }
    if (GetEntProp(entity, Prop_Send, "m_iTeamNum") == mercTeam)
    {
        return false;
    }
    SetEntProp(entity, Prop_Send, "m_bGlowEnabled", 0);
    return true;
}
