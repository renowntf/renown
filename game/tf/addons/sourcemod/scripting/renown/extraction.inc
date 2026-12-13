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
//   - Leaving the server, or the run ending (a map change, or a Raid, Escort
//     or No Respawns loss), loses what was not banked. A wave the robots take
//     only restarts; the haul stays. A run that is won banks every haul.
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

// True while this map plays by the extraction rules. A Gauntlet has no
// Teleporter and no haul (gauntlet.inc).
bool IsRenownExtractionActive()
{
    return g_Mode == Mode_Expedition && g_CvarExtraction != null && GetConVarBool(g_CvarExtraction) && !IsRenownGauntletRun();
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
        FormatEx(buffer, maxlen, "Haul %d XP · Teleporter opens soon", g_Haul[client]);
        return true;
    }
    int waves = GetRenownExtractionWavesLeft();
    if (IsRenownOneWaveRun())
    {
        FormatEx(buffer, maxlen, "Haul %d XP · %s", g_Haul[client], waves == 1 ? "Teleporter soon" : "Teleporter later");
        return true;
    }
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
        if (IsRenownOneWaveRun())
        {
            RenownChat(client, "Credits fill your {value}haul{reset}, bank it at the Teleporter");
        }
        else
        {
            RenownChat(client, "Credits fill your {value}haul{reset}, bank it every %d waves", every);
        }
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
        if (IsRenownOneWaveRun())
        {
            RenownChatAll("{value}Extraction{reset} called in, the Teleporter opens in a moment");
            ShowRenownAnnouncement("EXTRACTION CALLED IN\nThe Teleporter opens in a moment\nBank your haul or stay in");
        }
        else
        {
            RenownChatAll("{value}Extraction{reset} opens when the next wave starts");
            ShowRenownAnnouncement("EXTRACTION CALLED IN\nThe Teleporter opens with the next wave\nBank your haul or stay in");
        }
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

#include "renown/extraction_point.inc"

#include "renown/extraction_run.inc"
