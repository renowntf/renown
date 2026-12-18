#if defined _RENOWN_ESCORT_COURIER_INCLUDED
    #endinput
#endif
#define _RENOWN_ESCORT_COURIER_INCLUDED

// Escort: the Courier bot itself, who it walks for, its health and its look.
// Included from escort.inc.

// A merc on RED the Courier walks for. A test build (spcomp
// RENOWN_ESCORT_TEST=1) also counts RED bots other than the Courier, so the
// escort can be run on a local server without players.
bool IsRenownEscortMerc(int client)
{
#if defined RENOWN_ESCORT_TEST
    return client >= 1 && client <= MaxClients && IsClientInGame(client) && GetClientTeam(client) == RenownMercTeam() && client != GetRenownEscortCourier();
#else
    return IsRenownPlayer(client) && GetClientTeam(client) == RenownMercTeam();
#endif
}

int CountRenownEscortMercs()
{
    int mercs = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownEscortMerc(client))
        {
            mercs++;
        }
    }
    return mercs;
}

void SetRenownEscortHealth(int courier)
{
    int health = RENOWN_ESCORT_HEALTH_BASE + RENOWN_ESCORT_HEALTH_PER_MERC * CountRenownEscortMercs();
    if (health > RENOWN_ESCORT_HEALTH_MAX)
    {
        health = RENOWN_ESCORT_HEALTH_MAX;
    }
    // Raises TF2's own max health, so Medics and dispensers heal the Courier
    // all the way up instead of to the Engineer's 125, and the health above
    // 125 does not drain away like overheal (about 4 HP a second, seen on the
    // local test server).
    bool raised = false;
#if defined _tf2attributes_included
    if (LibraryExists("tf2attributes"))
    {
        TF2Attrib_SetByName(courier, "max health additive bonus", float(health - RENOWN_ESCORT_CLASS_HEALTH));
        TF2Attrib_ClearCache(courier);
        raised = true;
    }
#endif
    if (!raised)
    {
        // Without tf2attributes, TF2's own VScript sets the same attribute.
        char code[128];
        FormatEx(code, sizeof(code), "self.AddCustomAttribute(\"max health additive bonus\", %d, -1)", health - RENOWN_ESCORT_CLASS_HEALTH);
        SetVariantString(code);
        AcceptEntityInput(courier, "RunScriptCode");
    }
    if (HasEntProp(courier, Prop_Data, "m_iMaxHealth"))
    {
        SetEntProp(courier, Prop_Data, "m_iMaxHealth", health);
    }
    SetEntityHealth(courier, health);
    g_EscortMaxHealth = health;
}

// The Civilian model (bigger in the Escort playlist), the health for the squad, the gold tint and the outline.
void DressRenownEscortCourier(int courier)
{
    bool civilian = SetRenownCivilianModel(courier);
    ScaleRenownEscortCourier(courier);
    if (civilian)
    {
        char model[PLATFORM_MAX_PATH];
        GetClientModel(courier, model, sizeof(model));
        LogMessage("Renown escort on %s: the Courier wears the Civilian model %s at %.2fx size", g_CurrentMap, model, GetEntPropFloat(courier, Prop_Send, "m_flModelScale"));
    }
    SetRenownEscortHealth(courier);
    SetEntityRenderColor(courier, 219, 164, 65, 255);
    if (HasEntProp(courier, Prop_Send, "m_bGlowEnabled"))
    {
        SetEntProp(courier, Prop_Send, "m_bGlowEnabled", 1);
    }
}
