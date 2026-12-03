#if defined _RENOWN_INVASION_NOTICES_INCLUDED
    #endinput
#endif
#define _RENOWN_INVASION_NOTICES_INCLUDED

// Invasion's on-screen news for the robots:
//
//   Map messages. MvM maps tell the defenders about routes and gates with
//   game_text_tf set to display_to_team 2 (RED), which TF2 sends to RED only
//   (CTFHudNotify::Display). The robots must see them too ("The upper gate
//   has been enabled"), so each one RED gets is shown to BLU the same way.
//
//   Wave times. Every wave end says how long it took, to everyone:
//   "Wave 3 cleared in 3:12" for a won wave, "Wave 3 lost after 3:12".

// Called from the AcceptInput hook (invasion_inputs.inc) as a map entity
// is told to display.
void MirrorRenownInvasionMapText(int entity)
{
    char classname[32];
    GetEntityClassname(entity, classname, sizeof(classname));
    if (!StrEqual(classname, "game_text_tf") || GetEntProp(entity, Prop_Data, "m_iRecipientTeam") != view_as<int>(TFTeam_Red))
    {
        return;
    }
    char message[256], icon[64];
    GetEntPropString(entity, Prop_Data, "m_iszMessage", message, sizeof(message));
    GetEntPropString(entity, Prop_Data, "m_iszIcon", icon, sizeof(icon));
    if (message[0] == '\0')
    {
        return;
    }
    ShowRenownTeamHudNotice(TFTeam_Blue, message, icon);
    RenownTrace("invasion_map_text", "message=%s", message);
}

// TF2's own notice (the one game_text_tf makes), for one team.
void ShowRenownTeamHudNotice(TFTeam team, const char[] message, const char[] icon)
{
    int notice = CreateEntityByName("game_text_tf");
    if (notice == -1)
    {
        return;
    }
    char teamText[4];
    IntToString(view_as<int>(team), teamText, sizeof(teamText));
    DispatchKeyValue(notice, "message", message);
    DispatchKeyValue(notice, "icon", icon[0] != '\0' ? icon : "ico_notify_flag_moving_alt");
    DispatchKeyValue(notice, "display_to_team", teamText);
    DispatchKeyValue(notice, "background", teamText);
    if (!DispatchSpawn(notice))
    {
        AcceptEntityInput(notice, "Kill");
        return;
    }
    AcceptEntityInput(notice, "Display");
    CreateTimer(1.0, Timer_RemoveEntity, EntIndexToEntRef(notice), TIMER_FLAG_NO_MAPCHANGE);
}

// 3:12, or 1:02:03 from an hour on.
void FormatRenownClock(int seconds, char[] buffer, int maxlen)
{
    int total = seconds < 0 ? 0 : seconds;
    if (total >= 3600)
    {
        FormatEx(buffer, maxlen, "%d:%02d:%02d", total / 3600, (total / 60) % 60, total % 60);
        return;
    }
    FormatEx(buffer, maxlen, "%d:%02d", total / 60, total % 60);
}

void ShowRenownInvasionWaveTime(int wave, bool won)
{
    char clock[16];
    FormatRenownClock(RoundToFloor(GetGameTime() - g_WaveStartedAt), clock, sizeof(clock));
    char text[96];
    FormatEx(text, sizeof(text), won ? "Wave %d cleared in %s" : "Wave %d lost after %s", wave, clock);
    PrintCenterTextAll(text);
    RenownChatAll("%s.", text);
    RenownTrace("invasion_wave_time", "wave=%d won=%d text=%s", wave, won, text);
}
