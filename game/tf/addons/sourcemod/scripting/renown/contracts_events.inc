#if defined _RENOWN_CONTRACTS_EVENTS_INCLUDED
    #endinput
#endif
#define _RENOWN_CONTRACTS_EVENTS_INCLUDED

// Contracts: event hooks, team objectives and event matching.
// Included from contracts.inc.

void RegisterContractEventHooks()
{
    for (int index = 0; index < sizeof(g_CoreContractEvents); index++)
    {
        HookContractEvent(g_CoreContractEvents[index]);
    }
    for (int index = 0; index < g_ContractCount; index++)
    {
        HookContractEvent(g_ContractEvent[index]);
    }
}

// The plugin raises these itself: the game has no such event to hook. TF2
// does send mvm_kill_robot_delivering_bomb, but only for a robot already
// planting the bomb; the plugin raises it for every carrier (mvm_stats.inc).
bool IsRenownOwnEvent(const char[] eventName)
{
    return StrEqual(eventName, "renown_team_objective", false) || StrEqual(eventName, "renown_extraction", false) || StrEqual(eventName, "renown_robot_destroyed", false) || StrEqual(eventName, "renown_robot_seen", false) || StrEqual(eventName, "renown_boss_defeated", false)
        || StrEqual(eventName, "renown_gauntlet_wave", false) || StrEqual(eventName, "renown_perk_picked", false)
        || StrEqual(eventName, "renown_head_collected", false) || StrEqual(eventName, "mvm_kill_robot_delivering_bomb", false);
}

void HookContractEvent(const char[] eventName)
{
    if (eventName[0] == '\0')
    {
        return;
    }
    if (IsRenownOwnEvent(eventName))
    {
        return;
    }
    for (int index = 0; index < g_HookedEventCount; index++)
    {
        if (StrEqual(g_HookedEvents[index], eventName))
        {
            return;
        }
    }
    if (g_HookedEventCount >= RENOWN_MAX_HOOKED_EVENTS)
    {
        LogError("Renown event hook limit reached; cannot hook %s", eventName);
        return;
    }
    if (!HookEventEx(eventName, Event_RenownGameEvent, EventHookMode_Post))
    {
        LogError("Renown could not hook event %s; contracts using it will not progress", eventName);
        return;
    }
    strcopy(g_HookedEvents[g_HookedEventCount], sizeof(g_HookedEvents[]), eventName);
    g_HookedEventCount++;
}

// The "protect-engineer" objective counts every second. Its messages show once
// in this many seconds and when a merc finishes, or they would cover the
// screen for as long as the Courier lives (#973).
#define RENOWN_PROTECT_SHOW_SECONDS 30

int g_RenownProtectSeconds;
// True while a step counts without a message (contracts_progress.inc).
bool g_RenownContractQuiet;

// Whether this step of an objective is shown. Counts the seconds, so call it
// once a step.
bool ShowRenownObjectiveStep(const char[] objective)
{
    if (!StrEqual(objective, "protect-engineer", false))
    {
        return true;
    }
    return g_RenownProtectSeconds++ % RENOWN_PROTECT_SHOW_SECONDS == 0;
}

void AdvanceTeamObjectiveContracts(const char[] objective, int amount)
{
    bool quiet = !ShowRenownObjectiveStep(objective);
    int first, last;
    if (amount <= 0 || !GetContractEventRange("renown_team_objective", first, last))
    {
        return;
    }
    for (int index = first; index < last; index++)
    {
        int contract = g_EventContracts[index];
        if (!MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
        {
            continue;
        }
        bool matches = false;
        for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
        {
            if (StrEqual(g_ContractFilterFields[contract][filter], "objective", false))
            {
                matches = MatchesText(objective, g_ContractFilterValues[contract][filter]);
                break;
            }
        }
        if (!matches)
        {
            continue;
        }
        int actors[MAXPLAYERS + 1];
        int actorCount = FillAllRenownPlayers(actors, sizeof(actors));
        g_RenownContractQuiet = quiet;
        for (int actor = 0; actor < actorCount; actor++)
        {
            ApplyContractProgress(actors[actor], contract, amount);
        }
        // A merc who finished the contract ends the quiet (AddContractPoints).
        if (!g_RenownContractQuiet)
        {
            SendSharedContractHint(contract, objective);
        }
        g_RenownContractQuiet = false;
    }
}

public void Event_RenownGameEvent(Event event, const char[] name, bool dontBroadcast)
{
    if (IsRenownSapperEvent(event, name))
    {
        return;
    }
    // An Engineer putting down a building he carried is not a new building.
    if (IsRenownRedeployedBuilding(event, name))
    {
        return;
    }
    // Play outside a wave counts for nothing (wave_counting.inc): the
    // events still run, without the records and contracts.
    bool counted = IsRenownEventCounted(name);
    g_RenownEventUncounted = !counted;
    HandleRenownGameEvent(event, name);
    g_RenownEventUncounted = false;
    if (counted)
    {
        StartRenownContractCost();
        AdvanceContractsFromEvent(event, name);
        StopRenownContractCost();
    }
}

// To TF2 a sapper is a building: it sends player_builtobject for each one a
// Spy puts on a robot, and object_destroyed for one that is knocked off. Neither
// is a building for the stats and contracts (#887). Robots sapped are counted
// from the robot's condition (weapons_jobs.inc).
bool IsRenownSapperEvent(Event event, const char[] name)
{
    if (StrEqual(name, "player_builtobject", false))
    {
        return event.GetInt("object") == view_as<int>(TFObject_Sapper);
    }
    return StrEqual(name, "object_destroyed", false) && event.GetInt("objecttype") == view_as<int>(TFObject_Sapper);
}

// TF2 sends player_builtobject again when an Engineer puts down a building he
// picked up and carried: the building then has m_bCarryDeploy set.
bool IsRenownRedeployedBuilding(Event event, const char[] name)
{
    if (!StrEqual(name, "player_builtobject", false))
    {
        return false;
    }
    bool moved = IsRenownCarryDeployed(event.GetInt("index"));
    NoteRenownBuilding(moved);
    return moved;
}

bool IsRenownCarryDeployed(int entity)
{
    return entity > MaxClients && IsValidEntity(entity) && HasEntProp(entity, Prop_Send, "m_bCarryDeploy") && GetEntProp(entity, Prop_Send, "m_bCarryDeploy") != 0;
}

// A merc killed or hurt by their own rocket, sticky bomb or fire: TF2 names
// them as the attacker too, and they destroyed (#889) or damaged (#975) no
// robot.
bool IsRenownOwnWeaponHit(Event event, const char[] eventName)
{
    return (StrEqual(eventName, "player_death", false) || StrEqual(eventName, "player_hurt", false)) && event.GetInt("attacker") == event.GetInt("userid");
}

// Runs for every hooked event, so it checks only the contracts this event can
// match (contracts_index.inc).
void AdvanceContractsFromEvent(Event event, const char[] eventName)
{
    int cursor[3];
    GetContractEventRange(eventName, cursor[0], cursor[1]);
    bool ownHit = IsRenownOwnWeaponHit(event, eventName);
    int contract;
    while ((contract = NextContractOnEvent(cursor)) != -1)
    {
        if (ownHit && StrEqual(g_ContractActorField[contract], "attacker", false))
        {
            continue;
        }
        if (!MatchesContractContext(contract, event, eventName))
        {
            continue;
        }
        int amount = GetContractEventAmount(contract, event);
        if (amount <= 0)
        {
            continue;
        }
        int actors[MAXPLAYERS + 1];
        int actorCount = ResolveContractActors(contract, event, actors, sizeof(actors));
        for (int actor = 0; actor < actorCount; actor++)
        {
            // A wave clear or a mission pays only the mercs who cleared that
            // wave or completed the run (wave_credit.inc).
            if (RenownContractFitsMerc(contract, actors[actor]) && RenownMercEarnsEventCredit(actors[actor], eventName))
            {
                ApplyContractProgress(actors[actor], contract, amount);
            }
        }
    }
}

bool MatchesContractContext(int contract, Event event, const char[] eventName)
{
    if (!MatchesText(eventName, g_ContractEvent[contract]) || !MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
    {
        return false;
    }
    if (g_ContractMission[contract][0] != '\0' && !MatchesText(g_ContractMission[contract], "any"))
    {
        char mission[96];
        bool eventMissionMatches = GetEventText(event, "mission", mission, sizeof(mission)) && MatchesText(mission, g_ContractMission[contract]);
        if (!eventMissionMatches && !MatchesText(g_CurrentMission, g_ContractMission[contract]))
        {
            return false;
        }
    }
    for (int filter = 0; filter < RENOWN_MAX_CONTRACT_FILTERS; filter++)
    {
        if (g_ContractFilterFields[contract][filter][0] == '\0' || IsRenownMercFilter(g_ContractFilterFields[contract][filter]))
        {
            continue;
        }
        char actual[96];
        bool eventFieldMatches = GetEventText(event, g_ContractFilterFields[contract][filter], actual, sizeof(actual)) && MatchesText(actual, g_ContractFilterValues[contract][filter]);
        if (!eventFieldMatches && StrEqual(g_ContractFilterFields[contract][filter], "weapon", false) && ReadRenownSteeredSentry(event, actual, sizeof(actual)))
        {
            eventFieldMatches = MatchesText(actual, g_ContractFilterValues[contract][filter]);
        }
        bool waveFieldMatches = false;
        if (StrEqual(g_ContractFilterFields[contract][filter], "wave", false) || StrEqual(g_ContractFilterFields[contract][filter], "wave_index", false))
        {
            IntToString(g_Wave, actual, sizeof(actual));
            waveFieldMatches = MatchesText(actual, g_ContractFilterValues[contract][filter]);
        }
        if (!eventFieldMatches && !waveFieldMatches)
        {
            return false;
        }
    }
    return true;
}

int GetContractEventAmount(int contract, Event event)
{
    if (g_ContractAmountField[contract][0] == '\0')
    {
        return 1;
    }
    char amountText[32];
    if (!GetEventText(event, g_ContractAmountField[contract], amountText, sizeof(amountText)))
    {
        return 0;
    }
    return StringToInt(amountText);
}
