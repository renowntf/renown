/* Renown (#1004): Workshop maps with a gap in their bot mesh (nav mesh).

- Area 52's mercs spawn in a room with no mesh. A bot off the mesh has no path to
  anything, so it stood there for the whole mission: it is put on the nearest part of
  the mesh that leads to the hatch.
- TF2 marks where a bomb can drop when the round starts. On Spacepost no area gets the
  mark, and an Engineer, who builds only on marked areas, never found a nest. Without
  marks, the areas with a way to the hatch that the bot can walk to are used.

Maps with a whole mesh never get here: their bots stand on it and their areas are marked. */

//A bot this close to an area still finds its way onto the mesh by itself
#define MESHGAP_REACH	150.0
//Bots go to one of this many areas, so they do not all land on one spot
#define MESHGAP_SPOTS	6
#define MESHGAP_MIN_SIZE	50.0
//The same distance to the hatch that PickBuildArea keeps
#define MESHGAP_HATCH_RANGE	180.0
#define MESHGAP_NEST_TRIES	5

//How many bots were put on the mesh, for the wave report
int g_iMeshGapMoves;

static bool m_bToldOffMesh;
static bool m_bToldNoMarks;

void MeshGaps_MapStart()
{
	g_iMeshGapMoves = 0;
	m_bToldOffMesh = false;
	m_bToldNoMarks = false;
}

CTFNavArea GetNavAreaUnder(int client)
{
	return view_as<CTFNavArea>(TheNavMesh.GetNearestNavArea(GetAbsOrigin(client), false, MESHGAP_REACH, false, true, TEAM_ANY));
}

static bool IsInAnySpawnRoom(CTFNavArea area)
{
	return area.HasAttributeTF(BLUE_SPAWN_ROOM) || area.HasAttributeTF(RED_SPAWN_ROOM);
}

//Called a moment after each spawn of a defender bot
void MeshGaps_PutOnMesh(int client)
{
	int iAreaCount = TheNavAreas.Count;
	
	if (iAreaCount <= 0 || !IsPlayerAlive(client) || GetNavAreaUnder(client) != NULL_AREA)
		return;
	
	float origin[3]; origin = GetAbsOrigin(client);
	int team = GetClientTeam(client);
	
	//The nearest areas, nearest first
	CTFNavArea spots[MESHGAP_SPOTS];
	float distances[MESHGAP_SPOTS];
	int count;
	
	for (int i = 0; i < iAreaCount; i++)
	{
		CTFNavArea area = view_as<CTFNavArea>(TheNavAreas.Get(i));
		
		if (area == NULL_AREA || IsInAnySpawnRoom(area) || GetTravelDistanceToBombTarget(area) <= 0.0)
			continue;
		
		if (area.GetSizeX() < MESHGAP_MIN_SIZE || area.GetSizeY() < MESHGAP_MIN_SIZE || area.IsBlocked(team))
			continue;
		
		float center[3]; area.GetCenter(center);
		float distance = GetVectorDistance(origin, center);
		
		int at = count < MESHGAP_SPOTS ? count : MESHGAP_SPOTS;
		
		while (at > 0 && distances[at - 1] > distance)
		{
			if (at < MESHGAP_SPOTS)
			{
				spots[at] = spots[at - 1];
				distances[at] = distances[at - 1];
			}
			
			at--;
		}
		
		if (at >= MESHGAP_SPOTS)
			continue;
		
		spots[at] = area;
		distances[at] = distance;
		
		if (count < MESHGAP_SPOTS)
			count++;
	}
	
	if (count == 0)
		return;
	
	int first = GetRandomInt(0, count - 1);
	
	for (int i = 0; i < count; i++)
	{
		int pick = (first + i) % count;
		
		float spot[3]; spots[pick].GetCenter(spot);
		spot[2] += TFBOT_STEP_HEIGHT;
		
		TR_TraceHullFilter(spot, spot, {-24.0, -24.0, 0.0}, {24.0, 24.0, 82.0}, MASK_PLAYERSOLID, NextBotTraceFilterIgnoreActors, client);
		
		if (TR_DidHit())
			continue;
		
		TeleportEntity(client, spot, NULL_VECTOR, {0.0, 0.0, 0.0});
		g_iMeshGapMoves++;
		
		if (!m_bToldOffMesh)
		{
			m_bToldOffMesh = true;
			LogMessage("Defender Bots: this map has no bot mesh where bots spawn, so they are put on the nearest part that leads to the hatch (%.0f units away)", distances[pick]);
		}
		
		return;
	}
}

//Did TF2 mark any area where a bomb can drop? The first one ends the search
bool MapHasBombDropAreas()
{
	int iAreaCount = TheNavAreas.Count;
	int ways;
	
	for (int i = 0; i < iAreaCount; i++)
	{
		CTFNavArea area = view_as<CTFNavArea>(TheNavAreas.Get(i));
		
		if (area == NULL_AREA || IsInAnySpawnRoom(area))
			continue;
		
		if (area.HasAttributeTF(BOMB_DROP))
			return true;
		
		if (GetTravelDistanceToBombTarget(area) > 0.0)
			ways++;
	}
	
	if (!m_bToldNoMarks && iAreaCount > 0)
	{
		m_bToldNoMarks = true;
		LogMessage("Defender Bots: TF2 marked no area of this map for bomb drops, so Engineers build where there is a way to the hatch (%d of %d areas)", ways, iAreaCount);
	}
	
	return false;
}

bool IsNestGround(CTFNavArea area, bool marks)
{
	if (marks)
		return area.HasAttributeTF(BOMB_DROP);
	
	return GetTravelDistanceToBombTarget(area) >= MESHGAP_HATCH_RANGE && !area.IsBlocked(TEAM_ANY);
}

//A random area of the list; without marks, one the bot can walk to
CNavArea PickNest(ArrayList areas, int client, bool marks)
{
	if (areas.Length <= 0)
		return NULL_AREA;
	
	if (marks)
		return areas.Get(GetRandomInt(0, areas.Length - 1));
	
	for (int i = 0; i < MESHGAP_NEST_TRIES; i++)
	{
		CNavArea area = areas.Get(GetRandomInt(0, areas.Length - 1));
		
		float center[3]; area.GetCenter(center);
		
		if (IsPathToVectorPossible(client, center))
			return area;
	}
	
	return NULL_AREA;
}

//Where the robots come from when no spawn exit leads out of their spawn: the route
//hologram that is furthest from the hatch
CNavArea GetFrontArea()
{
	CNavArea front = NULL_AREA;
	float furthest;
	
	int holo = -1;
	
	while ((holo = FindEntityByClassname(holo, "prop_dynamic")) != -1)
	{
		char model[PLATFORM_MAX_PATH]; GetEntPropString(holo, Prop_Data, "m_ModelName", model, sizeof(model));
		
		if (!StrEqual(model, "models/props_mvm/robot_hologram.mdl"))
			continue;
		
		CTFNavArea area = view_as<CTFNavArea>(TheNavMesh.GetNearestNavArea(WorldSpaceCenter(holo), true, 500.0, false, true, TEAM_ANY));
		
		if (area == NULL_AREA || IsInAnySpawnRoom(area))
			continue;
		
		float distance = GetTravelDistanceToBombTarget(area);
		
		if (distance > furthest)
		{
			front = area;
			furthest = distance;
		}
	}
	
	return front;
}
