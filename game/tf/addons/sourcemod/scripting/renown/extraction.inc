#if defined _RENOWN_EXTRACTION_INCLUDED
    #endinput
#endif
#define _RENOWN_EXTRACTION_INCLUDED

// Extraction, the stake of an Expedition.
//
// Credit XP is paid at once, as before. On top of it every credit pickup in an
// Expedition fills the merc's haul: bonus XP that is only theirs once they
// take it out. The share grows with every wave survived since the merc
// deployed, so staying in is worth more and risks more.
//
//   - Every renown_extraction_every cleared waves a Teleporter opens somewhere
//     on the map for renown_extraction_window seconds. It opens when the next
//     wave starts, never in the quiet between waves, so getting out is a
//     fight. A merc who stands on it for renown_extraction_seconds banks the
//     haul as XP and is sent back to base with an empty haul.
//   - A merc who goes down keeps the haul if a teammate revives them at the
//     grave. Respawning without a revive costs half of it.
//   - Leaving the server, or the run ending in a wipe or a restart, loses
//     what was not banked. A run that is won banks every haul.
//
// Everything is built from what TF2 and Renown already have: MvM credits, the
// grave revive, the Engineer's Teleporter and the training annotation.

#define RENOWN_EXTRACTION_MODEL "models/buildables/teleporter_light.mdl"
#define RENOWN_EXTRACTION_PARTICLE "teleporter_red_charged_level3"
#define RENOWN_EXTRACTION_SENT_PARTICLE "teleported_red"
#define RENOWN_EXTRACTION_TARGETNAME "renown_extraction"
#define RENOWN_EXTRACTION_SOUND_OPEN "weapons/teleporter_ready.wav"
#define RENOWN_EXTRACTION_SOUND_SEND "weapons/teleporter_send.wav"
#define RENOWN_EXTRACTION_SOUND_BANKED "mvm/mvm_bought_upgrade.wav"
#define RENOWN_EXTRACTION_SOUND_LOST "mvm/mvm_money_vanish.wav"
#define RENOWN_EXTRACTION_ANNOTATION_ID 74100
#define RENOWN_EXTRACTION_RADIUS 110.0
#define RENOWN_EXTRACTION_HEIGHT 96.0
// The Teleporter is put about this far from the nearest merc: a trip, but one
// that fits in the window.
#define RENOWN_EXTRACTION_TRIP 1100.0
#define RENOWN_EXTRACTION_SAMPLES 10
// Share of each credit pickup that goes into the haul, in percent: the base,
// what every survived wave adds, and the most it can be.
#define RENOWN_HAUL_BASE_PERCENT 20
#define RENOWN_HAUL_STEP_PERCENT 10
#define RENOWN_HAUL_MAX_PERCENT 100
// Percent of the haul lost by respawning without a revive.
#define RENOWN_HAUL_DEATH_LOSS_PERCENT 50
#define RENOWN_HAUL_MAX 1000000
// A revived merc stands back up at the grave. Anyone this close to it along
// the ground, one frame after spawning, was revived.
#define RENOWN_HAUL_REVIVE_DISTANCE 192.0

ConVar g_CvarExtraction;
ConVar g_CvarExtractionEvery;
ConVar g_CvarExtractionWindow;
ConVar g_CvarExtractionSeconds;

int g_Haul[MAXPLAYERS + 1];
// Waves cleared since the merc deployed or last extracted.
int g_HaulDepth[MAXPLAYERS + 1];
bool g_HaulDowned[MAXPLAYERS + 1];
int g_HaulRevivedTick[MAXPLAYERS + 1];
int g_HaulIntroUserId[MAXPLAYERS + 1];
float g_ExtractionProgress[MAXPLAYERS + 1];
int g_ExtractionMarkedUserId[MAXPLAYERS + 1];
int g_ExtractionEmptyUserId[MAXPLAYERS + 1];

bool g_ExtractionOpen;
// The waves are done; the Teleporter opens when the next one starts.
bool g_ExtractionPending;
float g_ExtractionClosesAt;
float g_ExtractionOrigin[3];
int g_ExtractionWavesSince;
int g_ExtractionCountedWave;
float g_ExtractionCountedAt;
int g_ExtractionProp = INVALID_ENT_REFERENCE;
int g_ExtractionGlow = INVALID_ENT_REFERENCE;
int g_ExtractionEffect = INVALID_ENT_REFERENCE;

void CreateRenownExtractionConVars()
{
    g_CvarExtraction = CreateConVar("renown_extraction", "1", "Expeditions: credits fill a haul that is banked at a Teleporter", FCVAR_NOTIFY, true, 0.0, true, 1.0);
    g_CvarExtractionEvery = CreateConVar("renown_extraction_every", "3", "Cleared waves between two extraction Teleporters", FCVAR_NOTIFY, true, 1.0, true, 50.0);
    g_CvarExtractionWindow = CreateConVar("renown_extraction_window", "60", "Seconds an extraction Teleporter stays open", FCVAR_NOTIFY, true, 15.0, true, 300.0);
    g_CvarExtractionSeconds = CreateConVar("renown_extraction_seconds", "6", "Seconds a merc stands on the Teleporter to extract", FCVAR_NOTIFY, true, 1.0, true, 30.0);
}

void RenownExtractionMapStart()
{
    PrecacheModel(RENOWN_EXTRACTION_MODEL, true);
    PrecacheSound(RENOWN_EXTRACTION_SOUND_OPEN, true);
    PrecacheSound(RENOWN_EXTRACTION_SOUND_SEND, true);
    PrecacheSound(RENOWN_EXTRACTION_SOUND_BANKED, true);
    PrecacheSound(RENOWN_EXTRACTION_SOUND_LOST, true);
    // The map change removed the entities already.
    g_ExtractionOpen = false;
    g_ExtractionPending = false;
    g_ExtractionWavesSince = 0;
    g_ExtractionCountedWave = 0;
    g_ExtractionCountedAt = 0.0;
    g_ExtractionProp = INVALID_ENT_REFERENCE;
    g_ExtractionGlow = INVALID_ENT_REFERENCE;
    g_ExtractionEffect = INVALID_ENT_REFERENCE;
    for (int client = 1; client <= MaxClients; client++)
    {
        ResetRenownHaul(client);
    }
}

void ResetRenownHaul(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    g_Haul[client] = 0;
    g_HaulDepth[client] = 0;
    g_HaulDowned[client] = false;
    g_HaulRevivedTick[client] = 0;
    g_ExtractionProgress[client] = 0.0;
    g_ExtractionMarkedUserId[client] = 0;
    g_ExtractionEmptyUserId[client] = 0;
}

// True while this map plays by the extraction rules.
bool IsRenownExtractionActive()
{
    return g_Mode == Mode_Expedition && g_CvarExtraction != null && GetConVarBool(g_CvarExtraction);
}

bool IsRenownExtractionOpen()
{
    return g_ExtractionOpen;
}

int GetRenownHaul(int client)
{
    return client >= 1 && client <= MaxClients ? g_Haul[client] : 0;
}

// Cleared waves until the next Teleporter. 0 while one is open, and while
// one is waiting for the next wave to start.
int GetRenownExtractionWavesLeft()
{
    if (g_ExtractionOpen || g_ExtractionPending)
    {
        return 0;
    }
    int left = GetConVarInt(g_CvarExtractionEvery) - g_ExtractionWavesSince;
    return left < 1 ? 1 : left;
}

int GetRenownExtractionSecondsLeft()
{
    if (!g_ExtractionOpen)
    {
        return 0;
    }
    int left = RoundToCeil(g_ExtractionClosesAt - GetGameTime());
    return left < 0 ? 0 : left;
}

int GetRenownHaulPercent(int client)
{
    int percent = RENOWN_HAUL_BASE_PERCENT + g_HaulDepth[client] * RENOWN_HAUL_STEP_PERCENT;
    return percent > RENOWN_HAUL_MAX_PERCENT ? RENOWN_HAUL_MAX_PERCENT : percent;
}

// The second line of the credit XP hint. False when the merc carries nothing.
bool FormatRenownHaulLine(int client, char[] buffer, int maxlen)
{
    if (!IsRenownExtractionActive() || client < 1 || client > MaxClients || g_Haul[client] <= 0)
    {
        return false;
    }
    if (g_ExtractionOpen)
    {
        FormatEx(buffer, maxlen, "Haul %d XP · Teleporter is open", g_Haul[client]);
        return true;
    }
    if (g_ExtractionPending)
    {
        FormatEx(buffer, maxlen, "Haul %d XP · Teleporter opens next wave", g_Haul[client]);
        return true;
    }
    int waves = GetRenownExtractionWavesLeft();
    FormatEx(buffer, maxlen, "Haul %d XP · Teleporter in %d wave%s", g_Haul[client], waves, waves == 1 ? "" : "s");
    return true;
}

// Called for every credit pickup, after the credit XP itself was paid.
void AddRenownHaul(int client, int credits)
{
    if (!IsRenownExtractionActive() || !IsRenownPlayer(client) || !g_StateLoaded[client] || credits <= 0)
    {
        return;
    }
    int gain = RoundToFloor(float(credits) * float(GetRenownHaulPercent(client)) / 100.0);
    if (gain < 1)
    {
        gain = 1;
    }
    int next = SaturatingAdd(g_Haul[client], gain);
    g_Haul[client] = next > RENOWN_HAUL_MAX ? RENOWN_HAUL_MAX : next;
    int userId = GetClientUserId(client);
    if (g_HaulIntroUserId[client] != userId)
    {
        // Once per connection: the whole rule in one line.
        g_HaulIntroUserId[client] = userId;
        int every = GetConVarInt(g_CvarExtractionEvery);
        RenownChat(client, "Credits here also fill your {value}haul{reset}. Bank it at the Teleporter that opens every %d wave%s. Go down without a revive and half of it is gone.", every, every == 1 ? "" : "s");
    }
}

// An Expedition wave was cleared: every merc who is standing is one wave
// deeper, and every few waves the way out is called in.
void OnRenownExtractionWaveCleared(int wave)
{
    if (!IsRenownExtractionActive())
    {
        return;
    }
    // TF2 can send two wave-complete events for one wave (the second is the
    // "no gates lost" bonus). One wave counts once.
    float now = GetGameTime();
    if (wave == g_ExtractionCountedWave && now >= g_ExtractionCountedAt && now - g_ExtractionCountedAt < 5.0)
    {
        return;
    }
    g_ExtractionCountedWave = wave;
    g_ExtractionCountedAt = now;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (IsRenownPlayer(client) && GetClientTeam(client) == view_as<int>(TFTeam_Red) && IsPlayerAlive(client))
        {
            g_HaulDepth[client]++;
        }
    }
    if (g_ExtractionPending)
    {
        return;
    }
    // A wave cleared while the Teleporter is open already counts toward the
    // next one, so the rhythm stays one Teleporter every few waves.
    g_ExtractionWavesSince++;
    if (!g_ExtractionOpen && g_ExtractionWavesSince >= GetConVarInt(g_CvarExtractionEvery))
    {
        // Not now: between waves nothing shoots back, and the haul would be
        // banked without a fight.
        g_ExtractionPending = true;
        RenownChatAll("{value}Extraction{reset} is called in. The Teleporter opens when the next wave starts.");
        ShowRenownAnnouncement("EXTRACTION CALLED IN\nThe Teleporter opens with the next wave\nBank your haul or stay in");
    }
}

// A wave started: a Teleporter that was called in opens now.
void OnRenownExtractionWaveStarted()
{
    if (!g_ExtractionPending)
    {
        return;
    }
    if (!IsRenownExtractionActive())
    {
        g_ExtractionPending = false;
        return;
    }
    // Stays pending when no ground is found, and tries the wave after.
    if (OpenRenownExtraction())
    {
        g_ExtractionPending = false;
    }
}

float GetRenownNearestMercDistance(const float origin[3])
{
    float nearest = -1.0;
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        float distance = GetVectorDistance(position, origin);
        if (nearest < 0.0 || distance < nearest)
        {
            nearest = distance;
        }
    }
    return nearest;
}

// A ground spot a merc can stand on. It comes from the same checked nav
// spots the robots arrive on, never from a guessed coordinate. A map with no
// nav spots falls back to where a merc is standing right now, outside the
// spawn room.
bool FindRenownExtractionOrigin(float origin[3])
{
    bool found = false;
    float bestScore = 0.0;
    for (int sample = 0; sample < RENOWN_EXTRACTION_SAMPLES; sample++)
    {
        float candidate[3];
        if (!FindRandomThreatSpawnOrigin(candidate))
        {
            break;
        }
        float nearest = GetRenownNearestMercDistance(candidate);
        float score = nearest < 0.0 ? 0.0 : FloatAbs(nearest - RENOWN_EXTRACTION_TRIP);
        if (!found || score < bestScore)
        {
            found = true;
            bestScore = score;
            origin[0] = candidate[0];
            origin[1] = candidate[1];
            origin[2] = candidate[2];
        }
    }
    if (found)
    {
        return true;
    }
    int first = GetRandomInt(1, MaxClients);
    for (int offset = 0; offset < MaxClients; offset++)
    {
        int client = ((first + offset - 1) % MaxClients) + 1;
        if (!IsRenownPlayer(client) || !IsPlayerAlive(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red) || (GetEntityFlags(client) & FL_ONGROUND) == 0)
        {
            continue;
        }
        float position[3];
        GetClientAbsOrigin(client, position);
        // The same ground, spawn-room and hull checks as a nav spot, with
        // the merc who stands there left out of the hull check.
        if (FindRenownSafeSpawnCandidate(position, origin, client, 1.0))
        {
            return true;
        }
    }
    return false;
}

// False when no safe ground was found.
bool OpenRenownExtraction()
{
    float origin[3];
    if (!FindRenownExtractionOrigin(origin))
    {
        LogError("Renown extraction found no safe ground on %s", g_CurrentMap);
        return false;
    }
    RemoveRenownExtractionEntities();
    g_ExtractionOrigin[0] = origin[0];
    g_ExtractionOrigin[1] = origin[1];
    g_ExtractionOrigin[2] = origin[2];
    int window = GetConVarInt(g_CvarExtractionWindow);
    g_ExtractionOpen = true;
    g_ExtractionWavesSince = 0;
    g_ExtractionClosesAt = GetGameTime() + float(window);
    for (int client = 1; client <= MaxClients; client++)
    {
        g_ExtractionProgress[client] = 0.0;
        g_ExtractionMarkedUserId[client] = 0;
        g_ExtractionEmptyUserId[client] = 0;
    }

    int prop = CreateEntityByName("prop_dynamic_override");
    if (prop != -1)
    {
        DispatchKeyValue(prop, "targetname", RENOWN_EXTRACTION_TARGETNAME);
        DispatchKeyValue(prop, "model", RENOWN_EXTRACTION_MODEL);
        DispatchKeyValue(prop, "solid", "0");
        DispatchKeyValue(prop, "DefaultAnim", "running");
        if (DispatchSpawn(prop) && IsValidEntity(prop))
        {
            TeleportEntity(prop, origin, NULL_VECTOR, NULL_VECTOR);
            SetVariantString("running");
            AcceptEntityInput(prop, "SetAnimation");
            g_ExtractionProp = EntIndexToEntRef(prop);
            // An outline through walls, like a carried objective.
            int glow = CreateEntityByName("tf_glow");
            if (glow != -1)
            {
                DispatchKeyValue(glow, "target", RENOWN_EXTRACTION_TARGETNAME);
                DispatchKeyValue(glow, "GlowColor", "219 164 65 255");
                DispatchKeyValue(glow, "Mode", "0");
                if (DispatchSpawn(glow) && IsValidEntity(glow))
                {
                    AcceptEntityInput(glow, "Enable");
                    g_ExtractionGlow = EntIndexToEntRef(glow);
                }
                else if (IsValidEntity(glow))
                {
                    AcceptEntityInput(glow, "Kill");
                }
            }
        }
        else if (IsValidEntity(prop))
        {
            AcceptEntityInput(prop, "Kill");
        }
    }
    int effect = CreateEntityByName("info_particle_system");
    if (effect != -1)
    {
        DispatchKeyValue(effect, "effect_name", RENOWN_EXTRACTION_PARTICLE);
        if (DispatchSpawn(effect) && IsValidEntity(effect))
        {
            TeleportEntity(effect, origin, NULL_VECTOR, NULL_VECTOR);
            ActivateEntity(effect);
            AcceptEntityInput(effect, "start");
            g_ExtractionEffect = EntIndexToEntRef(effect);
        }
        else if (IsValidEntity(effect))
        {
            AcceptEntityInput(effect, "Kill");
        }
    }

    EmitSoundToAll(RENOWN_EXTRACTION_SOUND_OPEN);
    RenownChatAll("{value}Extraction is open{reset} for %d seconds. Stand on the Teleporter to bank your haul.", window);
    char announcement[160];
    FormatEx(announcement, sizeof(announcement), "EXTRACTION OPEN\nThe Teleporter is live for %d seconds\nStand on it to bank your haul", window);
    ShowRenownAnnouncement(announcement);
    return true;
}

void RemoveRenownExtractionEntity(int &reference)
{
    int entity = EntRefToEntIndex(reference);
    if (entity != INVALID_ENT_REFERENCE && IsValidEntity(entity))
    {
        AcceptEntityInput(entity, "Kill");
    }
    reference = INVALID_ENT_REFERENCE;
}

void RemoveRenownExtractionEntities()
{
    RemoveRenownExtractionEntity(g_ExtractionGlow);
    RemoveRenownExtractionEntity(g_ExtractionEffect);
    RemoveRenownExtractionEntity(g_ExtractionProp);
}

// The marker players see through walls: TF2's own training annotation, sent
// to one merc at a time.
void ShowRenownExtractionMarker(int client)
{
    Event annotation = CreateEvent("show_annotation", true);
    if (annotation == null)
    {
        return;
    }
    annotation.SetFloat("worldPosX", g_ExtractionOrigin[0]);
    annotation.SetFloat("worldPosY", g_ExtractionOrigin[1]);
    annotation.SetFloat("worldPosZ", g_ExtractionOrigin[2] + 72.0);
    annotation.SetInt("id", RENOWN_EXTRACTION_ANNOTATION_ID + client);
    annotation.SetString("text", "Extraction");
    annotation.SetFloat("lifetime", float(GetRenownExtractionSecondsLeft()));
    // The client only checks its own bit, so every bit is set and the event
    // itself goes to this one merc.
    annotation.SetInt("visibilityBitfield", -1);
    annotation.SetBool("show_distance", true);
    annotation.SetBool("show_effect", false);
    annotation.SetString("play_sound", "misc/null.wav");
    annotation.FireToClient(client);
    annotation.Cancel();
}

void HideRenownExtractionMarker(int client)
{
    Event annotation = CreateEvent("hide_annotation", true);
    if (annotation == null)
    {
        return;
    }
    annotation.SetInt("id", RENOWN_EXTRACTION_ANNOTATION_ID + client);
    annotation.FireToClient(client);
    annotation.Cancel();
}

// Takes the Teleporter and its markers away. announce tells the server when
// the next one opens.
void CloseRenownExtraction(bool announce)
{
    if (!g_ExtractionOpen)
    {
        return;
    }
    g_ExtractionOpen = false;
    RemoveRenownExtractionEntities();
    for (int client = 1; client <= MaxClients; client++)
    {
        // Every merc, marked or not: one who just respawned is between marks.
        if (IsClientInGame(client) && !IsFakeClient(client))
        {
            HideRenownExtractionMarker(client);
            if (g_ExtractionProgress[client] > 0.0)
            {
                PrintCenterText(client, "");
            }
        }
        g_ExtractionMarkedUserId[client] = 0;
        g_ExtractionProgress[client] = 0.0;
    }
    if (announce)
    {
        int waves = GetRenownExtractionWavesLeft();
        RenownChatAll("Extraction closed. The next Teleporter is %d wave%s away.", waves, waves == 1 ? "" : "s");
    }
}

// Runs every RENOWN_HEALTH_TICK seconds beside the Expedition rules.
void TickRenownExtraction()
{
    if (!g_ExtractionOpen)
    {
        return;
    }
    if (!IsRenownExtractionActive() || !g_RunActive)
    {
        CloseRenownExtraction(false);
        return;
    }
    if (GetGameTime() >= g_ExtractionClosesAt)
    {
        CloseRenownExtraction(true);
        return;
    }
    float required = GetConVarFloat(g_CvarExtractionSeconds);
    if (required < RENOWN_HEALTH_TICK)
    {
        required = RENOWN_HEALTH_TICK;
    }
    for (int client = 1; client <= MaxClients; client++)
    {
        if (!IsRenownPlayer(client) || GetClientTeam(client) != view_as<int>(TFTeam_Red))
        {
            continue;
        }
        int userId = GetClientUserId(client);
        if (g_ExtractionMarkedUserId[client] != userId)
        {
            // Also reaches a merc who joined after the Teleporter opened.
            g_ExtractionMarkedUserId[client] = userId;
            g_ExtractionProgress[client] = 0.0;
            ShowRenownExtractionMarker(client);
        }
        bool standing = false;
        if (IsPlayerAlive(client))
        {
            float position[3];
            GetClientAbsOrigin(client, position);
            float dx = position[0] - g_ExtractionOrigin[0];
            float dy = position[1] - g_ExtractionOrigin[1];
            float dz = position[2] - g_ExtractionOrigin[2];
            standing = dx * dx + dy * dy <= RENOWN_EXTRACTION_RADIUS * RENOWN_EXTRACTION_RADIUS && FloatAbs(dz) <= RENOWN_EXTRACTION_HEIGHT;
        }
        if (!standing)
        {
            if (g_ExtractionProgress[client] > 0.0)
            {
                g_ExtractionProgress[client] = 0.0;
                PrintCenterText(client, "");
            }
            continue;
        }
        if (g_Haul[client] <= 0)
        {
            if (g_ExtractionEmptyUserId[client] != userId)
            {
                g_ExtractionEmptyUserId[client] = userId;
                PrintCenterText(client, "No haul to bank yet");
            }
            continue;
        }
        g_ExtractionProgress[client] += RENOWN_HEALTH_TICK;
        if (g_ExtractionProgress[client] >= required)
        {
            ExtractRenownPlayer(client);
            // The last merc may have just left with the Teleporter still
            // open; it stays open for the others until the time is up.
            continue;
        }
        int percent = RoundToFloor(g_ExtractionProgress[client] * 100.0 / required);
        PrintCenterText(client, "Extracting %d%%", percent);
    }
}

// The merc takes the Teleporter home: the haul becomes XP for good.
void ExtractRenownPlayer(int client)
{
    int haul = g_Haul[client];
    int depth = g_HaulDepth[client];
    g_Haul[client] = 0;
    g_HaulDepth[client] = 0;
    g_HaulDowned[client] = false;
    g_ExtractionProgress[client] = 0.0;
    if (haul <= 0 || !IsRenownPlayer(client) || !g_StateLoaded[client])
    {
        return;
    }
    BankRenownHaul(client, haul);
    AdvanceRenownExtractionContracts(client, haul);

    // Leave through the Teleporter and come back at base.
    float origin[3];
    GetClientAbsOrigin(client, origin);
    AddStat(client, Stat_Extractions, 1);
    SpawnRenownExtractionFlash(origin);
    EmitSoundToAll(RENOWN_EXTRACTION_SOUND_SEND, client);
    g_RespawnAtGrave[client] = false;
    TF2_RespawnPlayer(client);

    char name[MAX_NAME_LENGTH];
    GetClientName(client, name, sizeof(name));
    RenownChatAll("{value}%s{reset} extracted with {value}%d XP{reset} after %d wave%s.", name, haul, depth, depth == 1 ? "" : "s");
    PrintCenterText(client, "Haul banked: +%d XP", haul);
    RenownPlayClientSound(client, RENOWN_EXTRACTION_SOUND_BANKED);
    SavePlayerState(client);
    SyncPlayer(client);
}

// The haul becomes career and season XP, and goes into the record.
void BankRenownHaul(int client, int haul)
{
    GrantRenownXp(client, haul);
    AddStat(client, Stat_HaulBanked, haul);
    if (haul > g_Stats[client][Stat_BestHaul])
    {
        g_Stats[client][Stat_BestHaul] = haul;
    }
}

void SpawnRenownExtractionFlash(const float origin[3])
{
    int particle = CreateEntityByName("info_particle_system");
    if (particle == -1)
    {
        return;
    }
    DispatchKeyValue(particle, "effect_name", RENOWN_EXTRACTION_SENT_PARTICLE);
    if (!DispatchSpawn(particle) || !IsValidEntity(particle))
    {
        if (IsValidEntity(particle))
        {
            AcceptEntityInput(particle, "Kill");
        }
        return;
    }
    TeleportEntity(particle, origin, NULL_VECTOR, NULL_VECTOR);
    ActivateEntity(particle);
    AcceptEntityInput(particle, "start");
    CreateTimer(2.0, Timer_RemoveEntity, EntIndexToEntRef(particle), TIMER_FLAG_NO_MAPCHANGE);
}

// Contracts can ask for extractions: event "renown_extraction". The amount
// field "haul" counts the XP taken out; without it one extraction counts 1.
void AdvanceRenownExtractionContracts(int client, int haul)
{
    for (int contract = 0; contract < g_ContractCount; contract++)
    {
        if (!StrEqual(g_ContractEvent[contract], "renown_extraction", false) || !MatchesText(GetModeName(), g_ContractMode[contract]) || !MatchesText(g_CurrentMap, g_ContractMap[contract]))
        {
            continue;
        }
        ApplyContractProgress(client, contract, StrEqual(g_ContractAmountField[contract], "haul", false) ? haul : 1);
    }
}

// A merc went down. The haul is in doubt until they are back on their feet.
void OnRenownHaulDeath(int client, int deathFlags)
{
    if (!IsRenownExtractionActive() || client < 1 || client > MaxClients || g_Haul[client] <= 0 || (deathFlags & RENOWN_DEATHFLAG_DEADRINGER) != 0)
    {
        return;
    }
    g_HaulDowned[client] = true;
    g_ExtractionProgress[client] = 0.0;
    if (RenownModifierActive(Modifier_Hardcore))
    {
        PrintHintText(client, "Down with %d XP of haul\nHardcore: no revive, half of it is gone", g_Haul[client]);
    }
    else
    {
        PrintHintText(client, "Down with %d XP of haul\nA revive saves all of it", g_Haul[client]);
    }
}

// One of the plugin's own revive paths brought this merc back.
void OnRenownHaulRevived(int client)
{
    if (client >= 1 && client <= MaxClients)
    {
        g_HaulRevivedTick[client] = GetGameTickCount();
    }
}

void OnRenownHaulSpawn(int client)
{
    if (client < 1 || client > MaxClients)
    {
        return;
    }
    // The game client drops its annotations when it respawns, so the next
    // tick sends the Teleporter marker again.
    g_ExtractionMarkedUserId[client] = 0;
    if (!g_HaulDowned[client])
    {
        return;
    }
    // One frame later a revived merc stands at the grave, and a merc who
    // respawned is still in the spawn room.
    RequestFrame(Frame_SettleRenownHaul, GetClientUserId(client));
}

public void Frame_SettleRenownHaul(any userId)
{
    int client = GetClientOfUserId(userId);
    if (client < 1 || client > MaxClients || !g_HaulDowned[client])
    {
        return;
    }
    g_HaulDowned[client] = false;
    if (!IsRenownPlayer(client) || g_Haul[client] <= 0)
    {
        return;
    }
    bool revived = GetGameTickCount() - g_HaulRevivedTick[client] <= 3;
    if (!revived && IsPlayerAlive(client))
    {
        // A Medic's own revive does not pass through this plugin. The
        // marker drops straight down from where the merc died, so only
        // the distance along the ground counts.
        float position[3];
        GetClientAbsOrigin(client, position);
        float dx = position[0] - g_GraveOrigins[client][0];
        float dy = position[1] - g_GraveOrigins[client][1];
        revived = dx * dx + dy * dy <= RENOWN_HAUL_REVIVE_DISTANCE * RENOWN_HAUL_REVIVE_DISTANCE;
    }
    if (revived)
    {
        return;
    }
    int lost = g_Haul[client] * RENOWN_HAUL_DEATH_LOSS_PERCENT / 100;
    if (lost < 1)
    {
        lost = 1;
    }
    g_Haul[client] -= lost;
    RenownChat(client, "{error}No revive.{reset} %d XP of your haul is gone, {value}%d XP{reset} left.", lost, g_Haul[client]);
    RenownPlayClientSound(client, RENOWN_EXTRACTION_SOUND_LOST);
}

// The run is over. A run that was won pays every haul out; after a wipe or a
// restart what nobody took out is gone.
void OnRenownExtractionRunEnded(bool won)
{
    CloseRenownExtraction(false);
    g_ExtractionPending = false;
    g_ExtractionWavesSince = 0;
    for (int client = 1; client <= MaxClients; client++)
    {
        int haul = g_Haul[client];
        g_Haul[client] = 0;
        g_HaulDepth[client] = 0;
        g_HaulDowned[client] = false;
        if (haul <= 0 || !IsRenownPlayer(client))
        {
            continue;
        }
        if (won && g_StateLoaded[client])
        {
            BankRenownHaul(client, haul);
            RenownChat(client, "Run won. Your haul is banked: {value}+%d XP{reset}.", haul);
            RenownPlayClientSound(client, RENOWN_EXTRACTION_SOUND_BANKED);
            continue;
        }
        RenownChat(client, "{error}The run ended before you extracted.{reset} %d XP of haul lost.", haul);
        RenownPlayClientSound(client, RENOWN_EXTRACTION_SOUND_LOST);
    }
}
