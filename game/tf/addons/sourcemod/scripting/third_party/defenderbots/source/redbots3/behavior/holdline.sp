/* Renown (#68): defender bots keep with the squad instead of charging in alone.

CTFBotDefenderAttack walks at the robot nearest the bomb wherever it is, up to the
robots' own spawn. This decides, once a second for each bot, whether that robot may
be chased:
- it may when it is near a merc, or no further from the hatch than the foremost merc
- else the nearest robot that may be chased is taken instead
- else the bot goes back to the squad, or towards the hatch when no merc is out, and
  shoots what it sees from there
- a hurt bot with robots close by, or one alone next to a giant, falls back for a while
When the bomb is about to go in, all of this is off and everyone fights.

It adds no path search: the way back uses the attack's own path and its repath timer,
less often than the chase does. A decision only measures straight distances. */

enum
{
	HOLD_NONE,
	HOLD_SQUAD,
	HOLD_FALLBACK
}

ConVar redbots_manager_hold;
ConVar redbots_manager_hold_think;
ConVar redbots_manager_hold_leash;
ConVar redbots_manager_hold_follow;
ConVar redbots_manager_hold_hatch_range;
ConVar redbots_manager_hold_danger;
ConVar redbots_manager_hold_support;
ConVar redbots_manager_hold_hurt;
ConVar redbots_manager_hold_recovered;
ConVar redbots_manager_hold_fallback_time;
ConVar redbots_manager_hold_fallback_cooldown;

//How often bots held back and fell back in this wave, for the wave report
int g_iHoldLineHolds;
int g_iHoldLineFallbacks;

static int m_iHold[MAXPLAYERS + 1];
//The teammate to go to; -1 with m_bHoldAtHatch is the hatch, -1 without it is nowhere
static int m_iHoldMate[MAXPLAYERS + 1];
static bool m_bHoldAtHatch[MAXPLAYERS + 1];
static int m_iHoldPick[MAXPLAYERS + 1];
static float m_flNextHoldThink[MAXPLAYERS + 1];
static float m_flFallbackUntil[MAXPLAYERS + 1];
static float m_flNextFallback[MAXPLAYERS + 1];

void DefenderHoldLine_CreateConVars()
{
	redbots_manager_hold = CreateConVar("sm_redbots_manager_hold", "1", "Bots keep with the squad and fall back when hurt, instead of charging in alone.", FCVAR_NONE, true, 0.0, true, 1.0);
	redbots_manager_hold_think = CreateConVar("sm_redbots_manager_hold_think", "1.0", "Seconds between two decisions of a bot about holding or falling back.", FCVAR_NONE, true, 0.25, true, 5.0);
	redbots_manager_hold_leash = CreateConVar("sm_redbots_manager_hold_leash", "1200.0", "Bots chase a robot this close to a merc, wherever the merc is.", FCVAR_NONE, true, 300.0);
	redbots_manager_hold_follow = CreateConVar("sm_redbots_manager_hold_follow", "350.0", "A bot going back to a teammate stops this close to them.", FCVAR_NONE, true, 100.0);
	redbots_manager_hold_hatch_range = CreateConVar("sm_redbots_manager_hold_hatch_range", "2000.0", "With no merc out, bots stay this close to the bomb hatch.", FCVAR_NONE, true, 300.0);
	redbots_manager_hold_danger = CreateConVar("sm_redbots_manager_hold_danger", "1000.0", "A robot this close makes a hurt bot, or one alone with a giant, fall back.", FCVAR_NONE, true, 100.0);
	redbots_manager_hold_support = CreateConVar("sm_redbots_manager_hold_support", "800.0", "A bot with no teammate this close is alone.", FCVAR_NONE, true, 100.0);
	redbots_manager_hold_hurt = CreateConVar("sm_redbots_manager_hold_hurt", "0.4", "A bot below this share of its health falls back.", FCVAR_NONE, true, 0.0, true, 1.0);
	redbots_manager_hold_recovered = CreateConVar("sm_redbots_manager_hold_recovered", "0.7", "A bot that fell back fights again from this share of its health.", FCVAR_NONE, true, 0.0, true, 1.0);
	redbots_manager_hold_fallback_time = CreateConVar("sm_redbots_manager_hold_fallback_time", "8.0", "Seconds a bot falls back at most.", FCVAR_NONE, true, 1.0);
	redbots_manager_hold_fallback_cooldown = CreateConVar("sm_redbots_manager_hold_fallback_cooldown", "12.0", "Seconds after a fall back before the bot does it again.", FCVAR_NONE, true, 0.0);
}

void DefenderHoldLine_Reset(int client)
{
	m_iHold[client] = HOLD_NONE;
	m_iHoldMate[client] = -1;
	m_bHoldAtHatch[client] = false;
	m_iHoldPick[client] = -1;
	m_flNextHoldThink[client] = 0.0;
	m_flFallbackUntil[client] = 0.0;
	m_flNextFallback[client] = 0.0;
}

//Called by CTFBotDefenderAttack with a valid m_iAttackTarget. True when the bot holds or falls back: it already moved.
//Otherwise m_iAttackTarget is the robot to chase.
bool DefenderHoldLine_Update(int actor, INextBot myBot)
{
	if (!redbots_manager_hold.BoolValue)
		return false;
	
	if (m_flNextHoldThink[actor] <= GetGameTime() || (m_iHold[actor] == HOLD_NONE && !IsHoldEnemy(actor, m_iHoldPick[actor])))
		HoldLine_Think(actor, m_iAttackTarget[actor]);
	
	if (m_iHold[actor] == HOLD_NONE)
	{
		m_iAttackTarget[actor] = m_iHoldPick[actor];
		return false;
	}
	
	HoldLine_Move(actor, myBot);
	
	return true;
}

static void HoldLine_Move(int actor, INextBot myBot)
{
	int mate = m_iHoldMate[actor];
	float goal[3];
	float stopRange = redbots_manager_hold_follow.FloatValue;
	
	if (mate != -1)
	{
		if (!IsHoldMate(actor, mate))
		{
			//They died or left, decide again
			m_flNextHoldThink[actor] = 0.0;
			return;
		}
		
		GetClientAbsOrigin(mate, goal);
	}
	else if (m_bHoldAtHatch[actor])
	{
		goal = GetBombHatchPosition();
		
		if (m_iHold[actor] == HOLD_SQUAD)
			stopRange = redbots_manager_hold_hatch_range.FloatValue;
	}
	else
	{
		return;
	}
	
	if (!myBot.IsRangeGreaterThanEx(goal, stopRange))
		return;
	
	if (m_flRepathTime[actor] <= GetGameTime())
	{
		m_flRepathTime[actor] = GetGameTime() + GetRandomFloat(0.8, 1.2);
		
		if (mate != -1)
			m_pPath[actor].ComputeToTarget(myBot, mate);
		else
			m_pPath[actor].ComputeToPos(myBot, goal);
	}
	
	m_pPath[actor].Update(myBot);
}

static void HoldLine_Think(int actor, int target)
{
	int before = m_iHold[actor];
	
	m_flNextHoldThink[actor] = GetGameTime() + redbots_manager_hold_think.FloatValue;
	m_iHold[actor] = HOLD_NONE;
	m_iHoldMate[actor] = -1;
	m_bHoldAtHatch[actor] = false;
	m_iHoldPick[actor] = target;
	
	//Only RED defends the hatch
	bool hatch = TF2_GetClientTeam(actor) == TFTeam_Red && FindEntityByClassname(-1, "func_capturezone") != -1 && FindBombNearestToHatch() != -1;
	
	//I'd rather lose the bot than lose the wave!
	if (hatch && IsFailureImminent(actor))
		return;
	
	if (HoldLine_ShouldFallBack(actor, before == HOLD_FALLBACK) && HoldLine_PickRefuge(actor, hatch))
	{
		m_iHold[actor] = HOLD_FALLBACK;
		
		if (before != HOLD_FALLBACK)
		{
			m_flFallbackUntil[actor] = GetGameTime() + redbots_manager_hold_fallback_time.FloatValue;
			m_flNextFallback[actor] = m_flFallbackUntil[actor] + redbots_manager_hold_fallback_cooldown.FloatValue;
			g_iHoldLineFallbacks++;
		}
		
		return;
	}
	
	HoldLine_PickTarget(actor, target, hatch);
	
	if (m_iHold[actor] == HOLD_SQUAD && before != HOLD_SQUAD)
		g_iHoldLineHolds++;
}

static bool HoldLine_ShouldFallBack(int actor, bool falling)
{
	if (TF2_IsInvulnerable(actor))
		return false;
	
	//Long enough, or too soon after the last time
	if (falling ? GetGameTime() >= m_flFallbackUntil[actor] : GetGameTime() < m_flNextFallback[actor])
		return false;
	
	float danger = redbots_manager_hold_danger.FloatValue;
	float health = float(GetClientHealth(actor)) / float(TEMP_GetPlayerMaxHealth(actor));
	float enough = falling ? redbots_manager_hold_recovered.FloatValue : redbots_manager_hold_hurt.FloatValue;
	
	if (health < enough && FindEnemyNearestToMe(actor, danger) != -1)
		return true;
	
	//Alone next to a giant
	return GerNearestTeammate(actor, redbots_manager_hold_support.FloatValue) == -1 && FindEnemyNearestToMe(actor, danger, true) != -1;
}

//Somewhere further from the nearest robot than here: a Medic if there is one, else the nearest teammate, else the hatch
static bool HoldLine_PickRefuge(int actor, bool hatch)
{
	int enemy = FindEnemyNearestToMe(actor, redbots_manager_hold_danger.FloatValue);
	
	if (enemy == -1)
		return false;
	
	float myOrigin[3]; GetClientAbsOrigin(actor, myOrigin);
	float enemyOrigin[3]; GetClientAbsOrigin(enemy, enemyOrigin);
	
	float myRange = GetVectorDistance(myOrigin, enemyOrigin);
	float bestScore = 999999.0;
	
	for (int i = 1; i <= MaxClients; i++)
	{
		if (!IsHoldMate(actor, i))
			continue;
		
		float origin[3]; GetClientAbsOrigin(i, origin);
		
		if (GetVectorDistance(origin, enemyOrigin) <= myRange)
			continue;
		
		float score = GetVectorDistance(origin, myOrigin);
		
		//A Medic is worth twice the walk
		if (TF2_GetPlayerClass(i) == TFClass_Medic)
			score *= 0.5;
		
		if (score < bestScore)
		{
			bestScore = score;
			m_iHoldMate[actor] = i;
		}
	}
	
	if (m_iHoldMate[actor] != -1)
		return true;
	
	if (!hatch)
		return false;
	
	float hatchOrigin[3]; hatchOrigin = GetBombHatchPosition();
	
	m_bHoldAtHatch[actor] = GetVectorDistance(hatchOrigin, enemyOrigin) > myRange;
	
	return m_bHoldAtHatch[actor];
}

//Sets the robot to chase, or HOLD_SQUAD and where to go when no robot may be chased
static void HoldLine_PickTarget(int actor, int target, bool hatch)
{
	float myOrigin[3]; GetClientAbsOrigin(actor, myOrigin);
	float hatchOrigin[3];
	
	if (hatch)
		hatchOrigin = GetBombHatchPosition();
	
	float mercs[MAXPLAYERS + 1][3];
	int mercCount;
	int nearestMerc = -1;
	float nearestRange = 999999.0;
	float line;
	
	for (int i = 1; i <= MaxClients; i++)
	{
		if (!IsHoldMate(actor, i) || IsTFBotPlayer(i))
			continue;
		
		//Shopping or just back from a respawn, not where the squad is
		if (TF2Util_IsPointInRespawnRoom(WorldSpaceCenter(i)))
			continue;
		
		GetClientAbsOrigin(i, mercs[mercCount]);
		
		float range = GetVectorDistance(mercs[mercCount], myOrigin);
		
		if (range < nearestRange)
		{
			nearestRange = range;
			nearestMerc = i;
		}
		
		if (hatch)
		{
			float depth = GetVectorDistance(mercs[mercCount], hatchOrigin);
			
			if (depth > line)
				line = depth;
		}
		
		mercCount++;
	}
	
	if (mercCount == 0)
	{
		if (!hatch)
		{
			//No merc and no bomb to go by: the bots stay together
			if (GerNearestTeammate(actor, redbots_manager_hold_leash.FloatValue) == -1)
			{
				m_iHoldMate[actor] = GerNearestTeammate(actor, 999999.0);
				
				if (m_iHoldMate[actor] != -1)
					m_iHold[actor] = HOLD_SQUAD;
			}
			
			return;
		}
		
		line = redbots_manager_hold_hatch_range.FloatValue;
	}
	
	if (IsHoldTargetNear(target, mercs, mercCount, hatch, hatchOrigin, line))
		return;
	
	int best = -1;
	float bestRange = 999999.0;
	
	for (int i = 1; i <= MaxClients; i++)
	{
		if (!IsHoldEnemy(actor, i) || IsSentryBusterRobot(i))
			continue;
		
		if (TF2Util_IsPointInRespawnRoom(WorldSpaceCenter(i)))
			continue;
		
		float origin[3]; GetClientAbsOrigin(i, origin);
		float range = GetVectorDistance(origin, myOrigin);
		
		if (range < bestRange && IsHoldTargetNear(i, mercs, mercCount, hatch, hatchOrigin, line))
		{
			bestRange = range;
			best = i;
		}
	}
	
	if (best != -1)
	{
		m_iHoldPick[actor] = best;
		return;
	}
	
	m_iHold[actor] = HOLD_SQUAD;
	m_iHoldMate[actor] = nearestMerc;
	m_bHoldAtHatch[actor] = nearestMerc == -1;
}

static bool IsHoldTargetNear(int target, const float mercs[MAXPLAYERS + 1][3], int mercCount, bool hatch, const float hatchOrigin[3], float line)
{
	float origin[3]; GetClientAbsOrigin(target, origin);
	
	if (hatch && GetVectorDistance(origin, hatchOrigin) <= line)
		return true;
	
	float leash = redbots_manager_hold_leash.FloatValue;
	
	for (int i = 0; i < mercCount; i++)
		if (GetVectorDistance(origin, mercs[i]) <= leash)
			return true;
	
	return false;
}

static bool IsHoldMate(int actor, int client)
{
	return client != actor && IsClientInGame(client) && IsPlayerAlive(client) && GetClientTeam(client) == GetClientTeam(actor);
}

static bool IsHoldEnemy(int actor, int client)
{
	return client > 0 && IsClientInGame(client) && IsPlayerAlive(client) && TF2_GetClientTeam(client) == GetPlayerEnemyTeam(actor);
}
