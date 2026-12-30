// Self-test modes: Renown's trace lines and what they count.
// Included from renown_selftest_modes.inc.

// ---------------------------------------------------------------- traces

int TraceCount(StringMap map, const char[] kind)
{
    int count;
    map.GetValue(kind, count);
    return count;
}

void AddTrace(StringMap map, const char[] kind)
{
    map.SetValue(kind, TraceCount(map, kind) + 1);
}

int ReadTraceInt(const char[] detail, const char[] key)
{
    char needle[32];
    FormatEx(needle, sizeof(needle), "%s=", key);
    int at = StrContains(detail, needle);
    if (at == -1)
    {
        return -1;
    }
    return StringToInt(detail[at + strlen(needle)]);
}

float ReadTraceFloat(const char[] detail, const char[] key)
{
    char needle[32];
    FormatEx(needle, sizeof(needle), "%s=", key);
    int at = StrContains(detail, needle);
    if (at == -1)
    {
        return 0.0;
    }
    return StringToFloat(detail[at + strlen(needle)]);
}

void NoteTrace(const char[] kind, const char[] detail)
{
    char line[128];
    FormatEx(line, sizeof(line), "%s%s %s", g_TraceNotes[0] != '\0' ? "; " : "", kind, detail);
    if (strlen(g_TraceNotes) + strlen(line) < sizeof(g_TraceNotes) - 1)
    {
        StrCat(g_TraceNotes, sizeof(g_TraceNotes), line);
    }
}

// aot.smx's own lines (robot_stuck, robot_fit, robot_regrow, robot_marker,
// aot_spawns_on, aot_tank_*) are counted with Renown's. AOT sends them to any
// plugin with this function, Renown or not, in every build.
public void AOT_OnTrace(const char[] kind, const char[] detail)
{
    Renown_OnTrace(kind, detail);
}

// The tick the suite last saw a wave fail in (Event_WaveFailed).
int g_WaveFailedTick = -1;

public void Renown_OnTrace(const char[] kind, const char[] detail)
{
    if (!g_Running)
    {
        return;
    }
    // A lost wave counts only while a wave runs: a jump before one is the
    // suite's doing. In endless MvM Renown restarts a lost wave with two jumps
    // in one tick (lost_wave.inc): the suite's wave ends at the first, Renown
    // counts the second.
    if (StrEqual(kind, "wave_fail") && g_State != State_Wave && g_WaveFailedTick != GetGameTickCount())
    {
        return;
    }
    AddTrace(g_TraceMap, kind);
    AddTrace(g_TraceWave, kind);
    int merc = GetClientOfUserId(g_MercUserId);
    OnGauntletTrace(kind, detail, merc);

    if (StrEqual(kind, "wave_start"))
    {
        g_StartSeen = true;
    }
    else if (StrEqual(kind, "wave_clear"))
    {
        // The wave check reads this 4 s after the wave ends, so only the first clear
        // since the test's wave began is that wave's. In an Expedition the next wave
        // can be a lone Tank, which Renown removes: that wave clears within those
        // seconds, with no start of its own.
        if (TraceCount(g_TraceWave, "wave_clear") == 1)
        {
            g_ClearedWaveHadStart = g_StartSeen;
        }
        g_StartSeen = false;
    }
    else if (StrEqual(kind, "wave_fail"))
    {
        g_StartSeen = false;
    }
    if (StrEqual(kind, "live_ready"))
    {
        OnLiveReadyTrace(detail);
    }
    else if (StrEqual(kind, "run_start"))
    {
        strcopy(g_RunStartDetail, sizeof(g_RunStartDetail), detail);
    }
    else if (StrEqual(kind, "run_end"))
    {
        strcopy(g_RunEndDetail, sizeof(g_RunEndDetail), detail);
        Info("Renown ended the run: %s", detail);
    }
    else if (StrEqual(kind, "extraction_open"))
    {
        g_HoldPos[0] = ReadTraceFloat(detail, "x");
        g_HoldPos[1] = ReadTraceFloat(detail, "y");
        g_HoldPos[2] = ReadTraceFloat(detail, "z");
        g_Hold = true;
        Info("extraction Teleporter open at %.0f %.0f %.0f; the merc goes to stand on it", g_HoldPos[0], g_HoldPos[1], g_HoldPos[2]);
    }
    else if (StrEqual(kind, "extraction_close"))
    {
        g_Hold = false;
    }
    else if (StrEqual(kind, "haul_bank"))
    {
        if (ReadTraceInt(detail, "client") == merc)
        {
            g_Hold = false;
        }
        Info("haul banked: %s", detail);
    }
    else if (StrEqual(kind, "boss_spawn"))
    {
        int entity = ReadTraceInt(detail, "entity");
        g_BossRef = entity > 0 && IsValidEntity(entity) ? EntIndexToEntRef(entity) : INVALID_ENT_REFERENCE;
        g_BossAt = GetEngineTime();
        Info("Halloween boss: %s", detail);
        CheckSelfTestMonoculusTeam(entity);
    }
    else if (StrEqual(kind, "boss_down") || StrEqual(kind, "boss_escape"))
    {
        g_BossRef = INVALID_ENT_REFERENCE;
        Info("Halloween boss %s: %s", StrEqual(kind, "boss_down") ? "down" : "left", detail);
    }
    else if (StrEqual(kind, "escort_start"))
    {
        int courier = ReadTraceInt(detail, "courier");
        g_CourierUserId = courier >= 1 && courier <= MaxClients && IsClientInGame(courier) ? GetClientUserId(courier) : 0;
        g_FollowCourier = true;
        Info("escort started: %s", detail);
    }
    else if (StrEqual(kind, "vip_start"))
    {
        OnCivilianStart(detail);
    }
    else if (StrEqual(kind, "vip_down"))
    {
        Info("the Civilian was knocked down: %s", detail);
    }
    else if (StrEqual(kind, "escort_done") || StrEqual(kind, "escort_fail"))
    {
        g_FollowCourier = false;
        g_CourierUserId = 0;
        Info("escort %s: %s", StrEqual(kind, "escort_done") ? "delivered" : "failed", detail);
    }
    else if (StrEqual(kind, "modifiers"))
    {
        g_ModifierBits = ReadTraceInt(detail, "bits");
    }
    else if (StrEqual(kind, "robot_scale"))
    {
        OnScaleTrace(detail);
    }
    else if (StrEqual(kind, "queue_ready"))
    {
        OnQueueReadyTrace();
    }
    else if (StrEqual(kind, "head_drop"))
    {
        OnHeadsDropTrace(detail);
    }
    else if (StrEqual(kind, "robot_stuck"))
    {
        int stuck = ReadTraceInt(detail, "client");
        char stuckName[64];
        if (stuck >= 1 && stuck <= MaxClients && IsClientInGame(stuck))
        {
            GetClientName(stuck, stuckName, sizeof(stuckName));
        }
        float stuckPos[3];
        float stuckVelocity[3];
        if (stuckName[0] != '\0')
        {
            GetClientAbsOrigin(stuck, stuckPos);
            GetEntPropVector(stuck, Prop_Data, "m_vecAbsVelocity", stuckVelocity);
        }
        g_StuckRemoved++;
        // The first few say where; a map full of them would bury the rest.
        if (g_StuckRemoved <= 6)
        {
            Info("removed a robot that could not leave its spawn room (AOT, or Renown in an Expedition): %s at %.0f %.0f %.0f, %.0f units from its spawn, speed %.0f",
                stuckName, stuckPos[0], stuckPos[1], stuckPos[2],
                stuckName[0] != '\0' && g_SpawnAt[stuck] > 0.0 ? GetVectorDistance(stuckPos, g_SpawnPos[stuck]) : -1.0, GetVectorLength(stuckVelocity));
        }
        if (g_StuckRemoved == 1)
        {
            NoteDoors(stuckPos);
        }
    }
    else if (StrEqual(kind, "wave_fail") || StrEqual(kind, "escort_off") || StrEqual(kind, "escort_none") || StrEqual(kind, "extraction_none") || StrEqual(kind, "boss_pending"))
    {
        if (TraceCount(g_TraceMap, kind) == 1)
        {
            NoteTrace(kind, detail);
        }
    }
}

// MONOCULUS! must come on TF2's Halloween team (5). On RED or BLU, TF2 makes
// it the small spell version a Spellbook summons, not the boss.
void CheckSelfTestMonoculusTeam(int entity)
{
    if (entity <= 0 || !IsValidEntity(entity))
    {
        return;
    }
    char classname[32];
    GetEntityClassname(entity, classname, sizeof(classname));
    if (!StrEqual(classname, "eyeball_boss"))
    {
        return;
    }
    int team = GetEntProp(entity, Prop_Send, "m_iTeamNum");
    if (team == 5)
    {
        Result("PASS", "boss_monoculus", "MONOCULUS! came as the real boss, on the Halloween team");
    }
    else
    {
        Result("FAIL", "boss_monoculus", "MONOCULUS! came on team %d, which TF2 turns into the small spell version", team);
    }
}
