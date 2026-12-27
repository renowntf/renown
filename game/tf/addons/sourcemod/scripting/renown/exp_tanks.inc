#if defined _RENOWN_EXP_TANKS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_TANKS_INCLUDED

// Expeditions, Raids and Escorts have no Tanks (#161). The bomb is off there,
// but a Tank still drives the map's track to the hatch, and a Tank that
// deploys ends the wave for everyone. So in those runs every Tank the
// mission's waves send is removed the frame after it appears, before it
// moves:
//   - TF2 takes it off the wave bar as it goes (CTFTankBoss::UpdateOnRemove)
//     and counts it gone, so the wave still ends when its robots are down
//   - the Tank icon is cleared from the wave bar while the wave runs
//   - the announcer's "Tank incoming" lines are not played
// The Gauntlet and Missions keep their Tanks, and Defend the Fort has one
// that cannot open the hatch (exp_roster_tank.inc).
// renown_expedition_tanks 1 brings them back.

// Wave bar icons that start with this are Tanks ("tank", and the custom
// Tank icons some missions give theirs).
#define RENOWN_EXP_TANK_ICON "tank"
#define RENOWN_EXP_TANK_ALERT "Announcer.MVM_Tank_Alert"
#define RENOWN_EXP_TANK_BAR_EVERY 1.0

ConVar g_CvarExpTanks;
float g_ExpTankBarNextAt;

void InitRenownExpeditionTanks()
{
    g_CvarExpTanks = CreateConVar("renown_expedition_tanks", "0", "Expeditions keep the mission's Tanks (1) or remove them as they appear (0)", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    HookEventEx("teamplay_broadcast_audio", Event_RenownExpeditionTankAlert, EventHookMode_Pre);
#if defined RENOWN_TESTS
    InitRenownExpeditionTankTests();
#endif
}

// The pure rule: an Expedition with no objective, and the setting off.
bool IsRenownTankFreeRun(bool expedition, RenownObjective objective, bool tanksKept)
{
    return expedition && objective != RenownObjective_Gauntlet && !tanksKept;
}

bool IsRenownExpeditionTankFree()
{
    bool kept = g_CvarExpTanks != null && g_CvarExpTanks.BoolValue;
    return IsRenownTankFreeRun(g_Mode == Mode_Expedition, GetRenownRunObjective(), kept) && !IsRenownRosterTankRun();
}

// From OnEntityCreated (playlist_effects.inc). The spawner sets the Tank up
// after it is created, so it goes on the next frame.
void HandleRenownExpeditionTankCreated(int entity, const char[] classname)
{
    if (entity <= MaxClients || !StrEqual(classname, "tank_boss", false))
    {
        return;
    }
    if (IsRenownRosterTankRun())
    {
        StartRenownRosterTank(entity);
    }
    else if (IsRenownExpeditionTankFree())
    {
        RequestFrame(Frame_RemoveRenownExpeditionTank, EntIndexToEntRef(entity));
    }
}

public void Frame_RemoveRenownExpeditionTank(any ref)
{
    int tank = EntRefToEntIndex(ref);
    if (tank == INVALID_ENT_REFERENCE || !IsValidEntity(tank) || !IsRenownExpeditionTankFree())
    {
        return;
    }
    RenownTrace("exp_tank_removed", "tank=%d", tank);
    RemoveEntity(tank);
}

// Blocks the announcer's Tank lines while Tanks are removed.
public Action Event_RenownExpeditionTankAlert(Event event, const char[] name, bool dontBroadcast)
{
    char sound[64];
    event.GetString("sound", sound, sizeof(sound));
    if (HandleRenownRosterTankAlert(sound))
    {
        return Plugin_Handled;
    }
    if (StrContains(sound, RENOWN_EXP_TANK_ALERT, false) == 0 && IsRenownExpeditionTankFree())
    {
        return Plugin_Handled;
    }
    return Plugin_Continue;
}

// From the rules tick: once a second, the wave bar loses its Tank icon.
void TickRenownExpeditionTanks()
{
    float now = GetGameTime();
    // The game time starts over on a new map.
    if (now < g_ExpTankBarNextAt && g_ExpTankBarNextAt - now <= RENOWN_EXP_TANK_BAR_EVERY)
    {
        return;
    }
    g_ExpTankBarNextAt = now + RENOWN_EXP_TANK_BAR_EVERY;
    if (IsRenownExpeditionTankFree())
    {
        ClearRenownWaveBarTanks();
    }
}

bool IsRenownTankIcon(const char[] icon)
{
    return StrContains(icon, RENOWN_EXP_TANK_ICON, false) == 0;
}

// Sets the wave bar's Tank count to 0 and takes those Tanks off the wave's
// enemy total. Returns how many it took off.
int ClearRenownWaveBarTanks()
{
    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount"))
    {
        return 0;
    }
    static const char nameProps[2][] = { "m_iszMannVsMachineWaveClassNames", "m_iszMannVsMachineWaveClassNames2" };
    static const char countProps[2][] = { "m_nMannVsMachineWaveClassCounts", "m_nMannVsMachineWaveClassCounts2" };
    static const char activeProps[2][] = { "m_bMannVsMachineWaveClassActive", "m_bMannVsMachineWaveClassActive2" };
    int removed;
    for (int table = 0; table < 2; table++)
    {
        // The icon names are string_t arrays: read through the data map.
        if (!HasEntProp(objective, Prop_Data, nameProps[table]) || !HasEntProp(objective, Prop_Send, countProps[table]))
        {
            continue;
        }
        int size = GetEntPropArraySize(objective, Prop_Send, countProps[table]);
        int names = GetEntPropArraySize(objective, Prop_Data, nameProps[table]);
        if (names < size)
        {
            size = names;
        }
        bool active = HasEntProp(objective, Prop_Send, activeProps[table]);
        for (int index = 0; index < size; index++)
        {
            int count = GetEntProp(objective, Prop_Send, countProps[table], _, index);
            if (count <= 0)
            {
                continue;
            }
            char icon[32];
            GetEntPropString(objective, Prop_Data, nameProps[table], icon, sizeof(icon), index);
            if (!IsRenownTankIcon(icon))
            {
                continue;
            }
            SetEntProp(objective, Prop_Send, countProps[table], 0, _, index);
            if (active)
            {
                SetEntProp(objective, Prop_Send, activeProps[table], 0, _, index);
            }
            removed += count;
        }
    }
    if (removed > 0)
    {
        int total = GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount") - removed;
        SetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveEnemyCount", total > 0 ? total : 0);
    }
    return removed;
}
