#if defined _RENOWN_INVASION_INPUTS_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_INPUTS_INCLUDED

// Invasion listens to two kinds of map entity input with DHooks on
// AcceptInput (its offset ships in SourceMod's own sdktools.games):
//
//   game_round_win RoundWin   a BLU win is the bomb going off: in Invasion
//                             it wins the wave instead of failing it
//                             (invasion_waves.inc), so the input is dropped
//   game_text_tf Display      a map's own message for RED (a gate opening,
//                             a route change) is shown to the robots too
//                             (invasion_notices.inc)

DynamicHook g_RenownInvasionInputHook;

void InitRenownInvasionInputs()
{
    GameData gamedata = new GameData("sdktools.games");
    if (gamedata == null)
    {
        LogError("Renown Invasion cannot read sdktools.games; deployed bombs will fail waves as in stock MvM");
        return;
    }
    int offset = gamedata.GetOffset("AcceptInput");
    delete gamedata;
    if (offset == -1)
    {
        LogError("Renown Invasion found no AcceptInput offset; deployed bombs will fail waves as in stock MvM");
        return;
    }
    g_RenownInvasionInputHook = new DynamicHook(offset, HookType_Entity, ReturnType_Bool, ThisPointer_CBaseEntity);
    g_RenownInvasionInputHook.AddParam(HookParamType_CharPtr);
    g_RenownInvasionInputHook.AddParam(HookParamType_CBaseEntity);
    g_RenownInvasionInputHook.AddParam(HookParamType_CBaseEntity);
    g_RenownInvasionInputHook.AddParam(HookParamType_Object, 20, DHookPass_ByVal | DHookPass_ODTOR | DHookPass_OCTOR | DHookPass_OASSIGNOP);
    g_RenownInvasionInputHook.AddParam(HookParamType_Int);
    // A late load: the map's entities are already there.
    HookRenownInvasionInputsOf("game_round_win");
    HookRenownInvasionInputsOf("game_text_tf");
}

bool IsRenownInvasionInputClass(const char[] classname)
{
    return StrEqual(classname, "game_round_win") || StrEqual(classname, "game_text_tf");
}

void HookRenownInvasionInputsOf(const char[] classname)
{
    int entity = -1;
    while ((entity = FindEntityByClassname(entity, classname)) != -1)
    {
        HookRenownInvasionInput(entity);
    }
}

void HookRenownInvasionInput(int entity)
{
    if (g_RenownInvasionInputHook != null && IsValidEntity(entity))
    {
        g_RenownInvasionInputHook.HookEntity(Hook_Pre, entity, OnRenownInvasionAcceptInput);
    }
}

// Every map entity of these classes is hooked when it is made; outside
// Invasion the hook lets everything through.
void HandleRenownInvasionInputEntityCreated(int entity, const char[] classname)
{
    if (IsRenownInvasionInputClass(classname))
    {
        HookRenownInvasionInput(entity);
    }
}

public MRESReturn OnRenownInvasionAcceptInput(int entity, DHookReturn hookReturn, DHookParam params)
{
    if (!g_RenownInvasion)
    {
        return MRES_Ignored;
    }
    char input[32];
    params.GetString(1, input, sizeof(input));
    char classname[32];
    GetEntityClassname(entity, classname, sizeof(classname));
    if (StrEqual(classname, "game_round_win"))
    {
        if (StrEqual(input, "RoundWin", false) && GetEntProp(entity, Prop_Data, "m_iTeamNum") == view_as<int>(TFTeam_Blue))
        {
            RenownTrace("invasion_round_win_blocked", "entity=%d", entity);
            OnRenownInvasionBombDetonated();
            hookReturn.Value = false;
            return MRES_Supercede;
        }
        return MRES_Ignored;
    }
    if (StrEqual(input, "Display", false))
    {
        MirrorRenownInvasionMapText(entity);
    }
    return MRES_Ignored;
}
