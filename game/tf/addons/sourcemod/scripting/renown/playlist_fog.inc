#if defined _RENOWN_PLAYLIST_FOG_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_FOG_INCLUDED

// Fog (modifier fog, #195): nobody sees further than about 1400 units. A merc
// is put on a fog controller of Renown's own, and the map's is given back when
// the modifier ends. Robots see through fog, so their sight is cut to the same
// distance through TF2's own bot script calls.
// Included from playlist.inc; playlist_squad_modifiers.inc turns it on and off.

#define RENOWN_FOG_START "300"
#define RENOWN_FOG_END "1400"
#define RENOWN_FOG_COLOUR "132 140 146"

// SetVariantString takes 128 characters, so the script comes in two parts: the
// robot's own sight is kept in its script scope, then cut. A shorter sight
// from the mission stays. Below 0 means TF2's normal sight.
#define RENOWN_FOG_KEEP_SIGHT "try{local r=self.GetMaxVisionRangeOverride();self.ValidateScriptScope();if(r!=1400)self.GetScriptScope().rs<-r}catch(e){}"
#define RENOWN_FOG_CUT_SIGHT "local s=self.GetScriptScope();if(s&&\"rs\" in s&&(s.rs<0||s.rs>1400))self.SetMaxVisionRangeOverride(1400.0)"
#define RENOWN_FOG_FREE_SIGHT "local s=self.GetScriptScope();if(s&&\"rs\" in s)self.SetMaxVisionRangeOverride(delete s.rs)"

int g_RenownFogController = INVALID_ENT_REFERENCE;
// The map's own controller of each merc in the fog, and who is in it.
int g_RenownFogBefore[MAXPLAYERS + 1] = { INVALID_ENT_REFERENCE, ... };
bool g_RenownFogOn[MAXPLAYERS + 1];
bool g_RenownFogPropMissing;

void ForgetRenownFog()
{
    g_RenownFogController = INVALID_ENT_REFERENCE;
    for (int client = 0; client <= MAXPLAYERS; client++)
    {
        ForgetRenownFogClient(client);
    }
}

void ForgetRenownFogClient(int client)
{
    g_RenownFogOn[client] = false;
    g_RenownFogBefore[client] = INVALID_ENT_REFERENCE;
}

// TF2 clears the map's entities when a mission starts again, so the
// controller is made when somebody needs it.
int GetRenownFogController()
{
    int fog = EntRefToEntIndex(g_RenownFogController);
    if (fog != INVALID_ENT_REFERENCE && IsValidEntity(fog))
    {
        return fog;
    }
    fog = CreateEntityByName("env_fog_controller");
    if (fog == -1)
    {
        LogError("Renown could not create the fog of the Fog modifier");
        return -1;
    }
    DispatchKeyValue(fog, "targetname", "renown_fog");
    DispatchKeyValue(fog, "fogenable", "1");
    DispatchKeyValue(fog, "fogblend", "0");
    DispatchKeyValue(fog, "fogcolor", RENOWN_FOG_COLOUR);
    DispatchKeyValue(fog, "fogstart", RENOWN_FOG_START);
    DispatchKeyValue(fog, "fogend", RENOWN_FOG_END);
    DispatchKeyValue(fog, "fogmaxdensity", "1");
    DispatchSpawn(fog);
    AcceptEntityInput(fog, "TurnOn");
    g_RenownFogController = EntIndexToEntRef(fog);
    return fog;
}

void ApplyRenownFogToMerc(int client)
{
    if (!HasEntProp(client, Prop_Send, "m_PlayerFog.m_hCtrl"))
    {
        if (!g_RenownFogPropMissing)
        {
            g_RenownFogPropMissing = true;
            LogError("Renown cannot find m_PlayerFog.m_hCtrl; the Fog modifier only shortens the robots' sight");
        }
        return;
    }
    int fog = GetRenownFogController();
    if (fog == -1)
    {
        return;
    }
    int current = GetEntPropEnt(client, Prop_Send, "m_PlayerFog.m_hCtrl");
    if (current == fog)
    {
        return;
    }
    g_RenownFogBefore[client] = current > 0 ? EntIndexToEntRef(current) : INVALID_ENT_REFERENCE;
    SetEntPropEnt(client, Prop_Send, "m_PlayerFog.m_hCtrl", fog);
    g_RenownFogOn[client] = true;
}

void ApplyRenownFogToRobot(int client)
{
    RunRenownFogScript(client, RENOWN_FOG_KEEP_SIGHT);
    RunRenownFogScript(client, RENOWN_FOG_CUT_SIGHT);
    g_RenownFogOn[client] = true;
}

void RunRenownFogScript(int client, const char[] script)
{
    SetVariantString(script);
    AcceptEntityInput(client, "RunScriptCode");
}

void ClearRenownFog()
{
    int fog = EntRefToEntIndex(g_RenownFogController);
    for (int client = 1; client <= MaxClients; client++)
    {
        if (g_RenownFogOn[client] && IsClientInGame(client))
        {
            if (IsFakeClient(client) && !IsRenownPlayer(client))
            {
                RunRenownFogScript(client, RENOWN_FOG_FREE_SIGHT);
            }
            else if (GetEntPropEnt(client, Prop_Send, "m_PlayerFog.m_hCtrl") == fog)
            {
                int before = EntRefToEntIndex(g_RenownFogBefore[client]);
                SetEntPropEnt(client, Prop_Send, "m_PlayerFog.m_hCtrl", before != INVALID_ENT_REFERENCE && IsValidEntity(before) ? before : -1);
            }
        }
        ForgetRenownFogClient(client);
    }
    if (fog != INVALID_ENT_REFERENCE && IsValidEntity(fog))
    {
        AcceptEntityInput(fog, "Kill");
    }
    g_RenownFogController = INVALID_ENT_REFERENCE;
}
