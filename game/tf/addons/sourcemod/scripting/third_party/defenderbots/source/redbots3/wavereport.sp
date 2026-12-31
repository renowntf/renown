/* Renown (#68): one server log line for each wave with defender bots in it, so their deaths
per wave can be compared between builds and settings. No names in it. */

static bool m_bWaveRunning;
static int m_iWave;
static float m_flWaveStart;
static int m_iMostBots;
static int m_iBotDeaths;
static int m_iBotDeathsAlone;
static int m_iMercDeaths;
//Renown (#1004): is anyone stuck where they spawned, and do Engineers find a nest?
static int m_iBotsOut;
static int m_iBotSentries;

//Before the plugin's other wave hooks, which kick the bots
void InitWaveReport()
{
	HookEvent("mvm_begin_wave", Event_WaveReportBegin);
	HookEvent("mvm_wave_complete", Event_WaveReportComplete);
	HookEvent("mvm_wave_failed", Event_WaveReportFailed);
	HookEvent("player_death", Event_WaveReportDeath);
	HookEvent("player_builtobject", Event_WaveReportBuilt);
}

void WaveReport_MapStart()
{
	m_bWaveRunning = false;
	m_iBotSentries = 0;
}

static void Event_WaveReportBegin(Event event, const char[] name, bool dontBroadcast)
{
	m_bWaveRunning = true;
	m_iWave = event.GetInt("wave_index") + 1;
	m_flWaveStart = GetGameTime();
	m_iMostBots = 0;
	m_iBotDeaths = 0;
	m_iBotDeathsAlone = 0;
	m_iMercDeaths = 0;
	g_iHoldLineHolds = 0;
	g_iHoldLineFallbacks = 0;
	m_iBotsOut = WaveReport_CountBotsOut();
	
	WaveReport_CountBots();
}

static void Event_WaveReportComplete(Event event, const char[] name, bool dontBroadcast)
{
	WaveReport_Log("won");
}

static void Event_WaveReportFailed(Event event, const char[] name, bool dontBroadcast)
{
	WaveReport_Log("lost");
}

static void Event_WaveReportDeath(Event event, const char[] name, bool dontBroadcast)
{
	//A Dead Ringer's fake death is none
	if (!m_bWaveRunning || event.GetInt("death_flags") & TF_DEATHFLAG_DEADRINGER)
		return;
	
	int client = GetClientOfUserId(event.GetInt("userid"));
	
	if (client < 1 || !IsClientInGame(client))
		return;
	
	if (g_bIsDefenderBot[client])
	{
		WaveReport_CountBots();
		m_iBotDeaths++;
		
		if (GerNearestTeammate(client, redbots_manager_hold_support.FloatValue) == -1)
			m_iBotDeathsAlone++;
	}
	else if (!IsFakeClient(client) && TF2_GetClientTeam(client) == GetDefendersTeam())
	{
		m_iMercDeaths++;
	}
}

//A sentry counts for the wave it was built for, so also from before that wave
static void Event_WaveReportBuilt(Event event, const char[] name, bool dontBroadcast)
{
	int client = GetClientOfUserId(event.GetInt("userid"));
	
	if (client > 0 && g_bIsDefenderBot[client] && event.GetInt("object") == view_as<int>(TFObject_Sentry))
		m_iBotSentries++;
}

//Bots that stand on the bot mesh and outside a spawn room
static int WaveReport_CountBotsOut()
{
	int bots;
	
	for (int i = 1; i <= MaxClients; i++)
	{
		if (!IsClientInGame(i) || !g_bIsDefenderBot[i] || !IsPlayerAlive(i))
			continue;
		
		CTFNavArea area = GetNavAreaUnder(i);
		
		if (area != NULL_AREA && !area.HasAttributeTF(RED_SPAWN_ROOM) && !area.HasAttributeTF(BLUE_SPAWN_ROOM))
			bots++;
	}
	
	return bots;
}

static void WaveReport_CountBots()
{
	int bots;
	
	for (int i = 1; i <= MaxClients; i++)
		if (IsClientInGame(i) && g_bIsDefenderBot[i])
			bots++;
	
	if (bots > m_iMostBots)
		m_iMostBots = bots;
}

static void WaveReport_Log(const char[] result)
{
	//The game also fails a wave when a mission loads
	if (!m_bWaveRunning)
		return;
	
	m_bWaveRunning = false;
	
	WaveReport_CountBots();
	
	if (m_iMostBots == 0)
		return;
	
	LogMessage("Defender Bots: wave %d %s after %d s, %d bots, %d bot deaths (%d alone), %d merc deaths, %d holds, %d fall backs, %d out of spawn at the start, %d sentries built, %d put on the mesh", m_iWave, result, RoundToFloor(GetGameTime() - m_flWaveStart), m_iMostBots, m_iBotDeaths, m_iBotDeathsAlone, m_iMercDeaths, g_iHoldLineHolds, g_iHoldLineFallbacks, m_iBotsOut, m_iBotSentries, g_iMeshGapMoves);
	
	m_iBotSentries = 0;
	g_iMeshGapMoves = 0;
}
