#if defined _RENOWN_REVIVES_INCLUDED
    #endinput
#endif
#define _RENOWN_REVIVES_INCLUDED

void SetupNativeReviveSupport()
{
    EnsureRenownReviveNative();
#if defined RENOWN_TESTS
    RegServerCmd("sm_renown_test_revive", Command_RenownTestRevive, "Test build: kill the RED stand-in, check its revive marker and revive it");
#endif
}

// A loop: it plays until StopReviveBeam stops it.
#define RENOWN_REVIVE_HEAL_SOUND ")weapons/medigun_heal.wav"

public void RenownReviveMapStart()
{
    PrecacheScriptSound("WeaponMedigun.HealingTarget");
    // TF2 precaches this one only on MvM maps; a revive on a normal map
    // (AOT routes) would play nothing without it.
    PrecacheScriptSound("MVM.PlayerRevived");
    PrecacheSound("weapons/medigun_heal.wav", true);
}

// TF2 exposes the real MvM revive implementation through CTFReviveMarker.
// gamedata/renown.revivemarker.txt is Renown's own file (windows, windows64,
// linux, linux64), shipped with the plugin. Without it, or when a TF2 update
// breaks it, revives use the plugin's own fallback and say so once.
#define RENOWN_REVIVE_GAMEDATA "renown.revivemarker"
#define RENOWN_REVIVE_ADD_HEALTH "CTFReviveMarker::AddMarkerHealth"
// Native heal ticks in a row that left the marker health where it was. That
// many means AddMarkerHealth ignores Renown (a TF2 update), so revives switch
// to the plugin fallback instead of never finishing.
#define RENOWN_REVIVE_NATIVE_STALL_TICKS 8

Handle g_RenownReviveAddMarkerHealth = null;
bool g_RenownReviveNativeAttempted;
int g_RenownReviveMarkerReviverOffset = -1;
int g_RenownReviveNativeStalls;
bool g_RenownRevivePrompted[MAXPLAYERS + 1];

public void HandleRenownEntityCreated(int entity, const char[] classname)
{
    if (entity > MaxClients && StrEqual(classname, "entity_revive_marker", false))
    {
        SDKHook(entity, SDKHook_SpawnPost, OnReviveMarkerSpawnPost);
    }
    // The holiday bomb and cash (seasonal_models.inc).
    HandleRenownHolidayEntityCreated(entity, classname);
    // Spawn rooms, for a carried Sentry Gun (sentry_spawn.inc).
    HandleRenownSentrySpawnEntityCreated(entity, classname);
}

public void OnReviveMarkerSpawnPost(int entity)
{
    if (!IsValidEntity(entity))
    {
        return;
    }
    if (RenownModifierActive(Modifier_Hardcore))
    {
        // Hardcore has no revives, including TF2's own Medic revive marker.
        // Removed on the next frame, outside the spawn callback.
        RequestFrame(Frame_KillRenownReviveMarker, EntIndexToEntRef(entity));
        return;
    }
    RegisterReviveMarker(entity, -1);
}

void RegisterExistingReviveMarkers()
{
    int marker = -1;
    while ((marker = FindEntityByClassname(marker, "entity_revive_marker")) != -1)
    {
        RegisterReviveMarker(marker, -1);
    }
}

public Action OnReviveMarkerStartTouch(int entity, int other)
{
    // Timer_ReviveMarkers counts all living mercs at this same marker.
    return Plugin_Continue;
}

public Action OnReviveMarkerEndTouch(int entity, int other)
{
    return Plugin_Continue;
}

void RegisterReviveMarker(int marker, int owner)
{
    if (g_ReviveMarkers == null || !IsValidEntity(marker))
    {
        return;
    }

    EnsureRenownReviveNative();
    int record = FindReviveMarkerRecord(marker);
    if (record == -1)
    {
        record = g_ReviveMarkers.Push(EntIndexToEntRef(marker));
        g_ReviveMarkers.Set(record, owner, 1);
        g_ReviveMarkers.Set(record, view_as<int>(0.0), 2);
        g_ReviveMarkers.Set(record, -1, 3);
        g_ReviveMarkers.Set(record, 0, 4);
        SDKHook(marker, SDKHook_StartTouch, OnReviveMarkerStartTouch);
        SDKHook(marker, SDKHook_EndTouch, OnReviveMarkerEndTouch);
    }
    else if (owner > 0)
    {
        g_ReviveMarkers.Set(record, owner, 1);
    }

    int propOwner = GetReviveMarkerOwner(marker);
    if (propOwner > 0)
    {
        g_ReviveMarkers.Set(record, propOwner, 1);
        g_RenownRevivePrompted[propOwner] = false;
    }
}

#include "renown/revives_hud.inc"

#include "renown/revives_tick.inc"

#include "renown/revives_markers.inc"

#include "renown/revives_native.inc"

#include "renown/revives_revive.inc"

public void HandleRenownEntityDestroyed(int entity)
{
    // RegisterReviveMarker never stores the same marker twice, so one lookup
    // is enough. RemoveReviveMarkerRecord handles a null list.
    if (g_ReviveMarkers != null)
    {
        RemoveReviveMarkerRecord(entity);
    }
}

#include "renown/revives_tests.inc"
