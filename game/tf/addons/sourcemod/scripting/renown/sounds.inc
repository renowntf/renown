#if defined _RENOWN_SOUNDS_INCLUDED
    #endinput
#endif
#define _RENOWN_SOUNDS_INCLUDED

#define RENOWN_SOUND_TOKEN_PICKUP "ui/item_medal_pickup.wav"
#define RENOWN_SOUND_CONTRACT_COMPLETE "ui/quest_status_tick_advanced_complete.wav"
#define RENOWN_SOUND_WAVE_START "mvm/mvm_bought_in.wav"
#define RENOWN_SOUND_WAVE_MID "music/mvm_end_mid_wave.wav"
#define RENOWN_SOUND_WAVE_FINAL "music/mvm_end_last_wave.wav"
#define RENOWN_SOUND_MISSION_COMPLETE "music/rd_finale.wav"
#define RENOWN_SOUND_MISSION_FAIL "ui/notification_alert.wav"
#define RENOWN_SOUND_VARIANT_SPAWN "misc/halloween/spell_spawn_boss.wav"
#define RENOWN_SOUND_VARIANT_DISAPPEAR "misc/halloween/spell_spawn_boss_disappear.wav"
#define RENOWN_SOUND_SKELETON_SPAWN "misc/halloween/spell_skeleton_horde_rise.wav"
#define RENOWN_SOUND_SKELETON_BREAK "misc/halloween/skeleton_break.wav"
#define RENOWN_SOUND_DUCK_PICKUP "misc/halloween/duck_pickup_pos_01.wav"
#define RENOWN_SOUND_PRESSURE "mvm/mvm_used_powerup.wav"
#define RENOWN_SOUND_CURRENCY "mvm/mvm_money_pickup.wav"
#define RENOWN_SOUND_DROP_BEEP "player/cyoa_pda_beep8.wav"
#define RENOWN_SOUND_SILENT "misc/null.wav"

char g_RenownSupplyDropSounds[][] =
{
    "ambient_mp3/lair/cap_3_rolling_thunder1.mp3",
    "ambient_mp3/lair/cap_3_rolling_thunder2.mp3",
    "ambient_mp3/lair/cap_3_rolling_thunder3.mp3"
};

void PrecacheRenownSounds()
{
    PrecacheSound(RENOWN_SOUND_TOKEN_PICKUP, true);
    PrecacheSound(RENOWN_SOUND_CONTRACT_COMPLETE, true);
    PrecacheSound(RENOWN_SOUND_WAVE_START, true);
    PrecacheSound(RENOWN_SOUND_WAVE_MID, true);
    PrecacheSound(RENOWN_SOUND_WAVE_FINAL, true);
    PrecacheSound(RENOWN_SOUND_MISSION_COMPLETE, true);
    PrecacheSound(RENOWN_SOUND_MISSION_FAIL, true);
    PrecacheSound(RENOWN_SOUND_VARIANT_SPAWN, true);
    PrecacheSound(RENOWN_SOUND_VARIANT_DISAPPEAR, true);
    PrecacheSound(RENOWN_SOUND_SKELETON_SPAWN, true);
    PrecacheSound(RENOWN_SOUND_SKELETON_BREAK, true);
    PrecacheSound(RENOWN_SOUND_DUCK_PICKUP, true);
    PrecacheSound(RENOWN_SOUND_PRESSURE, true);
    PrecacheSound(RENOWN_SOUND_CURRENCY, true);
    PrecacheSound(RENOWN_SOUND_DROP_BEEP, true);
    // The silent sound the extraction and escort annotations play.
    PrecacheSound(RENOWN_SOUND_SILENT, true);
    for (int index = 0; index < sizeof(g_RenownSupplyDropSounds); index++)
    {
        PrecacheSound(g_RenownSupplyDropSounds[index], true);
    }
    // Chaos robots (chaos.inc).
    PrecacheRenownChaosSounds();
}

void PlayRenownWaveStartSound()
{
    EmitSoundToAll(RENOWN_SOUND_WAVE_START);
}

void PlayRenownWaveCompleteSound(bool finalWave)
{
    EmitSoundToAll(finalWave ? RENOWN_SOUND_WAVE_FINAL : RENOWN_SOUND_WAVE_MID);
}

void PlayRenownMissionCompleteSound()
{
    EmitSoundToAll(RENOWN_SOUND_MISSION_COMPLETE);
}

void PlayRenownMissionFailSound()
{
    EmitSoundToAll(RENOWN_SOUND_MISSION_FAIL);
}

void PlayRenownTokenPickupSound(int entity)
{
    if (IsValidEntity(entity))
    {
        EmitSoundToAll(RENOWN_SOUND_TOKEN_PICKUP, entity);
    }
}

void PlayRenownContractCompleteSound(int client)
{
    if (IsRenownPlayer(client))
    {
        EmitSoundToClient(client, RENOWN_SOUND_CONTRACT_COMPLETE);
    }
}

void PlayRenownVariantSpawnSound(int entity)
{
    if (IsValidEntity(entity))
    {
        EmitSoundToAll(RENOWN_SOUND_VARIANT_SPAWN, entity);
    }
}

void PlayRenownSkeletonSpawnSound(int entity)
{
    if (IsValidEntity(entity))
    {
        EmitSoundToAll(RENOWN_SOUND_SKELETON_SPAWN, entity);
    }
}

void PlayRenownPressureSound(int entity)
{
    if (IsValidEntity(entity))
    {
        EmitSoundToAll(RENOWN_SOUND_PRESSURE, entity);
    }
}

void PlayRenownSupplyDropSpawnSound(int entity)
{
    if (IsValidEntity(entity))
    {
        EmitSoundToAll(g_RenownSupplyDropSounds[GetRandomInt(0, sizeof(g_RenownSupplyDropSounds) - 1)], entity);
    }
}
