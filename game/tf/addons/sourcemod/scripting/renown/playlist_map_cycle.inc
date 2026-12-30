#if defined _RENOWN_PLAYLIST_MAP_CYCLE_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_MAP_CYCLE_INCLUDED

// One map change after a won mission (renowntf/renown#221).
//
// TF2 changes the map after an MvM victory on its own: its mission cycle runs
// tf_mvm_victory_reset_time seconds after the win (60), and every merc who
// closes TF2's loot panel ("done_viewing_loot") cuts that wait short, down to
// 15 seconds. A playlist changes the map as well (playlist_rotation.inc), so
// the two ran against each other: on 21 Dec a server loaded the playlist's next
// map, and eight seconds later TF2 loaded a map of its own over it.
//
// While a playlist runs, TF2's change waits longer than the playlist's ever
// does. It stays as the way out for a server whose playlist has no next map.
// A party's workshop mission (player_mission.inc) has its own end too.
// Included from playlist.inc.

// Seconds TF2 waits. The playlist waits up to 120 (renown_playlist_rotate_delay)
// and 8 for the API's answer, and open end screens hold the map a while more.
// TF2 tells the mercs' games the time in one byte, so it stays under 256.
#define RENOWN_TF2_MAP_CYCLE_SECONDS 240.0

// What tf_mvm_victory_reset_time was before; -1 while Renown leaves it alone.
float g_RenownTf2MapCycleBefore = -1.0;

// From CreateRenownPlaylistConVars.
void CreateRenownPlaylistMapCycle()
{
    AddCommandListener(Listener_RenownLootViewed, "done_viewing_loot");
}

// From RenownPlaylistConfigsExecuted, on every map.
void ApplyRenownPlaylistMapCycle()
{
    if (GetConfiguredRenownPlaylist() >= 0 || IsRenownPlayerMissionMap())
    {
        SetRenownEndlessCvar("tf_mvm_victory_reset_time", RENOWN_TF2_MAP_CYCLE_SECONDS, g_RenownTf2MapCycleBefore);
        return;
    }
    RestoreRenownPlaylistMapCycle();
}

// Also from RenownPlaylistPluginEnd.
void RestoreRenownPlaylistMapCycle()
{
    RestoreRenownEndlessCvar("tf_mvm_victory_reset_time", g_RenownTf2MapCycleBefore);
}

public Action Listener_RenownLootViewed(int client, const char[] command, int args)
{
    return GetConfiguredRenownPlaylist() >= 0 || IsRenownPlayerMissionMap() ? Plugin_Handled : Plugin_Continue;
}
