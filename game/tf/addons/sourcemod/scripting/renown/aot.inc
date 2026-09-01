#if defined _RENOWN_AOT_INCLUDED
    #endinput
#endif
#define _RENOWN_AOT_INCLUDED

#define RENOWN_AOT_POPFILE_CONFIG "configs/renown_aot_popfiles.cfg"

bool IsRenownAotMap()
{
    return GetConVarBool(g_CvarAotEnabled) && !IsMvMMap();
}

bool IsRenownSafeAotPopfile(const char[] popfile)
{
    if (popfile[0] == '\0')
    {
        return false;
    }
    for (int index = 0; popfile[index] != '\0'; index++)
    {
        char current = popfile[index];
        if ((current < 'a' || current > 'z') && (current < 'A' || current > 'Z') && (current < '0' || current > '9') && current != '_' && current != '-')
        {
            return false;
        }
    }
    return true;
}

bool ResolveRenownAotPopfile(char[] popfile, int maxlen)
{
    popfile[0] = '\0';
    GetConVarString(g_CvarAotPopfile, popfile, maxlen);
    TrimString(popfile);
    if (!StrEqual(popfile, "auto", false) && IsRenownSafeAotPopfile(popfile))
    {
        return true;
    }

    KeyValues config = new KeyValues("RenownAotPopfiles");
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), RENOWN_AOT_POPFILE_CONFIG);
    if (!config.ImportFromFile(path))
    {
        delete config;
        LogError("Renown AOT population config could not be loaded: %s", path);
        popfile[0] = '\0';
        return false;
    }
    config.GetString(g_CurrentMap, popfile, maxlen);
    delete config;
    TrimString(popfile);
    if (!IsRenownSafeAotPopfile(popfile))
    {
        LogError("Renown AOT has no safe population file for map %s", g_CurrentMap);
        popfile[0] = '\0';
        return false;
    }
    return true;
}

int EnsureRenownAotGameRules()
{
    int gameRules = FindEntityByClassname(-1, "tf_gamerules");
    if (gameRules == -1)
    {
        gameRules = CreateEntityByName("tf_gamerules");
        if (gameRules == -1 || !DispatchSpawn(gameRules))
        {
            if (IsValidEntity(gameRules))
            {
                AcceptEntityInput(gameRules, "Kill");
            }
            return -1;
        }
        ActivateEntity(gameRules);
    }
    if (!IsValidEntity(gameRules))
    {
        return -1;
    }
    if (HasEntProp(gameRules, Prop_Send, "m_bPlayingMannVsMachine"))
    {
        SetEntProp(gameRules, Prop_Send, "m_bPlayingMannVsMachine", 1);
    }
    if (HasEntProp(gameRules, Prop_Send, "m_nGameType"))
    {
        SetEntProp(gameRules, Prop_Send, "m_nGameType", 5);
    }
    return gameRules;
}

int EnsureRenownAotLogic()
{
    int logic = FindEntityByClassname(-1, "tf_logic_mann_vs_machine");
    if (logic == -1)
    {
        logic = CreateEntityByName("tf_logic_mann_vs_machine");
        if (logic == -1 || !DispatchSpawn(logic))
        {
            if (IsValidEntity(logic))
            {
                AcceptEntityInput(logic, "Kill");
            }
            return -1;
        }
        ActivateEntity(logic);
    }
    if (!IsValidEntity(logic))
    {
        return -1;
    }
    AcceptEntityInput(logic, "Enable");
    return logic;
}

void StartRenownAotRuntime()
{
    g_RenownAotRuntime = false;
    g_RenownAotPopfile[0] = '\0';
    if (!IsRenownAotMap() || (g_Mode != Mode_Aot && g_Mode != Mode_Expedition))
    {
        return;
    }
    if (!ResolveRenownAotPopfile(g_RenownAotPopfile, sizeof(g_RenownAotPopfile)))
    {
        return;
    }
    if (EnsureRenownAotGameRules() == -1 || EnsureRenownAotLogic() == -1)
    {
        LogError("Renown AOT could not create the MvM rules bridge on %s", g_CurrentMap);
        g_RenownAotPopfile[0] = '\0';
        return;
    }

    g_RenownAotRuntime = true;
    if (g_CvarMvmEndless != null)
    {
        SetConVarInt(g_CvarMvmEndless, g_Mode == Mode_Expedition ? 1 : 0);
    }
    ServerCommand("tf_mvm_popfile %s", g_RenownAotPopfile);
    LogMessage("Renown AOT runtime enabled for %s with population %s; map entities are supplied by SourcePawn Stripper", g_CurrentMap, g_RenownAotPopfile);
}
