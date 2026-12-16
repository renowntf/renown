#if defined _RENOWN_ADS_INCLUDED
    #endinput
#endif
#define _RENOWN_ADS_INCLUDED

void CreateRenownAdsConVars()
{
    g_CvarVppAdsEnabled = CreateConVar("renown_vpp_ads", "1", "Load the Titan VPP ad MOTD in the hidden panel", FCVAR_NOTIFY);
    g_CvarVppAdsInterval = CreateConVar("renown_vpp_ads_interval", "100.0", "Seconds between hidden VPP ad MOTD loads", FCVAR_NOTIFY);
    g_CvarVppAdsUrl = CreateConVar("renown_vpp_ads_url", "https://motd.vppgamingnetwork.com/1131", "Titan VPP ad MOTD URL", FCVAR_PROTECTED);
}

void StartRenownVppAdsTimer()
{
    StopRenownVppAdsTimer();
    if (!GetConVarBool(g_CvarVppAdsEnabled))
    {
        return;
    }
    float interval = GetConVarFloat(g_CvarVppAdsInterval);
    if (interval < 30.0)
    {
        interval = 30.0;
    }
    g_VppAdsTimer = CreateTimer(interval, Timer_RenownVppAds, _, TIMER_REPEAT | TIMER_FLAG_NO_MAPCHANGE);
}

void StopRenownVppAdsTimer()
{
    if (g_VppAdsTimer != null)
    {
        KillTimer(g_VppAdsTimer);
        g_VppAdsTimer = null;
    }
}

public Action Timer_RenownVppAds(Handle timer)
{
    if (!GetConVarBool(g_CvarVppAdsEnabled))
    {
        g_VppAdsTimer = null;
        return Plugin_Stop;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || IsFakeClient(client) || GetClientTeam(client) < 2)
        {
            continue;
        }
        if (HasEntProp(client, Prop_Send, "m_bInUpgradeZone") && GetEntProp(client, Prop_Send, "m_bInUpgradeZone") == 1)
        {
            continue;
        }
        // The ad shares the MOTD panel: loading it would close an open page.
        if (IsRenownMotdOpen(client))
        {
            continue;
        }
        ShowRenownVppAd(client);
    }
    return Plugin_Continue;
}

void ShowRenownVppAd(int client)
{
    char url[256];
    GetConVarString(g_CvarVppAdsUrl, url, sizeof(url));
    if (url[0] == '\0')
    {
        return;
    }
    KeyValues setup = new KeyValues("data");
    setup.SetString("title", "");
    setup.SetNum("type", MOTDPANEL_TYPE_URL);
    setup.SetString("msg", url);
    // Keep the VPP panel hidden so it can load the Titan ad impression without
    // interrupting a merc during combat, an upgrade, or a revive.
    ShowVGUIPanel(client, "info", setup, false);
    delete setup;
    ForgetRenownMotdBehindAd(client);
}
