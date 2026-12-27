#if defined _RENOWN_MVM_CONTEXT_INCLUDED
    #endinput
#endif
#define _RENOWN_MVM_CONTEXT_INCLUDED

bool IsRenownMvmRuntime()
{
    return IsMvMMap() || g_RenownAotRuntime;
}

// Adapted from Titan's stock MvM helpers: the objective resource is the
// authoritative runtime source for the loaded population file and wave count.
// The tf_mvm_popfile cvar remains the first source because it is available
// before the objective resource has finished replicating its network props.
int FindRenownObjectiveResource()
{
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, "tf_objective_resource")) != -1)
    {
        if (IsValidEntity(entity))
        {
            return entity;
        }
    }
    return -1;
}

void NormalizeRenownPopfile(char[] popfile, int maxlen)
{
    ReplaceString(popfile, maxlen, "scripts/population/", "", false);
    ReplaceString(popfile, maxlen, ".pop", "", false);
    TrimString(popfile);
}

// The running mission under its Renown name (mission_files.inc).
bool ReadRenownMvmPopfile(char[] popfile, int maxlen)
{
    popfile[0] = '\0';
    if (!IsRenownMvmRuntime())
    {
        return false;
    }

    if (g_CvarMvmPopfile != null)
    {
        GetConVarString(g_CvarMvmPopfile, popfile, maxlen);
        NormalizeRenownPopfile(popfile, maxlen);
        StripRenownBotsName(popfile);
        if (popfile[0] != '\0' && !StrEqual(popfile, "0", false))
        {
            RestoreRenownMissionName(popfile, maxlen);
            return true;
        }
    }

    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_iszMvMPopfileName"))
    {
        popfile[0] = '\0';
        return false;
    }

    GetEntPropString(objective, Prop_Send, "m_iszMvMPopfileName", popfile, maxlen);
    NormalizeRenownPopfile(popfile, maxlen);
    // A mission with a Bot Multiplier keeps its name (bot_multiplier.inc).
    StripRenownBotsName(popfile);
    RestoreRenownMissionName(popfile, maxlen);
    return popfile[0] != '\0' && !StrEqual(popfile, "0", false);
}

int ReadRenownMvmCurrentWave()
{
    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineWaveCount"))
    {
        return 0;
    }
    // An Expedition holds TF2's HUD on wave 1 (one_wave.inc).
    return RenownOneWaveRead(GetEntProp(objective, Prop_Send, "m_nMannVsMachineWaveCount"), GetRenownHiddenWave());
}

int ReadRenownMvmTotalWaves()
{
    int objective = FindRenownObjectiveResource();
    if (objective == -1 || !HasEntProp(objective, Prop_Send, "m_nMannVsMachineMaxWaveCount"))
    {
        return 0;
    }
    return GetEntProp(objective, Prop_Send, "m_nMannVsMachineMaxWaveCount");
}

void RefreshRenownMvmContext()
{
    if (!IsRenownMvmRuntime())
    {
        g_TotalWaves = 0;
        return;
    }

    int currentWave = ReadRenownMvmCurrentWave();
    if (currentWave > 0)
    {
        g_Wave = currentWave;
    }

    int totalWaves = ReadRenownMvmTotalWaves();
    if (totalWaves > 0)
    {
        g_TotalWaves = totalWaves;
    }
}

int GetRenownTotalWaves()
{
    return g_TotalWaves > 0 ? g_TotalWaves : RENOWN_TOTAL_MISSION_WAVES;
}
