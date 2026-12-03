#if defined _RENOWN_SELFTEST_ASSETS_INCLUDED
    #endinput
#endif
#define _RENOWN_SELFTEST_ASSETS_INCLUDED

// AOT self-test: spawn names, Where points, sounds, icons and models.
// Included from renown_aot_selftest.sp.

// The spawn names AOT templates use besides "spawnbot". The plugin puts them
// on every AOT map, so a mission switched to later finds its spawn points.
char g_CommonSpawnNames[][] = {
    "spawnbot_giant",
    "spawnbot_chief",
    "spawnbot_mission_spy",
    "spawnbot_mission_sniper",
    "spawnbot_mission_engineer",
    "spawnbot_mission_sentry_buster",
    "spawnbot_mission_sentrybuster",
    "flankers",
    "behind"
};

void CheckCommonSpawnNames()
{
    int missing;
    char list[256];
    for (int i = 0; i < sizeof(g_CommonSpawnNames); i++)
    {
        int disabled;
        if (CountSpawnPoints(g_CommonSpawnNames[i], disabled) == 0)
        {
            missing++;
            Format(list, sizeof(list), "%s%s%s", list, list[0] != '\0' ? ", " : "", g_CommonSpawnNames[i]);
        }
    }
    if (missing > 0)
    {
        Result("FAIL", "spawn-names", "%d of %d spawn names other AOT missions use are not on the map: %s", missing, sizeof(g_CommonSpawnNames), list);
    }
    else
    {
        Result("PASS", "spawn-names", "all %d spawn names other AOT missions use are on the map", sizeof(g_CommonSpawnNames));
    }
}

void CheckWheres(StringMap wheres)
{
    StringMapSnapshot snapshot = wheres.Snapshot();
    char name[64];
    for (int i = 0; i < snapshot.Length; i++)
    {
        snapshot.GetKey(i, name, sizeof(name));
        int disabled;
        int count = CountSpawnPoints(name, disabled);
        if (count == 0)
        {
            Result("FAIL", "spawn-point", "%s: none on the map; robots that spawn there cannot appear", name);
        }
        else if (disabled == count)
        {
            Result("FAIL", "spawn-point", "%s: all %d are disabled", name, count);
        }
        else
        {
            Result("PASS", "spawn-point", "%s: %d (%d disabled)", name, count, disabled);
        }
    }
    if (snapshot.Length == 0)
    {
        Result("WARN", "spawn-point", "the mission names no spawn points");
    }
    delete snapshot;
}

void CheckPopSounds(StringMap sounds)
{
    StringMapSnapshot snapshot = sounds.Snapshot();
    char sound[256];
    int missing;
    for (int i = 0; i < snapshot.Length; i++)
    {
        snapshot.GetKey(i, sound, sizeof(sound));
        if (SoundResolves(sound))
        {
            continue;
        }
        // Valve's own missions (mvm_mannworks_advanced) name this sound and
        // TF2 has none by that name: it plays nothing and harms nothing.
        if (StrEqual(sound, "Announcer.IncomingMob", false))
        {
            Info("mission sound %s is not in TF2 (Valve's own missions name it too); it plays nothing", sound);
            continue;
        }
        missing++;
        Result("FAIL", "mission-sound", "%s does not resolve", sound);
    }
    if (missing == 0)
    {
        Result("PASS", "mission-sound", "the mission's %d sounds resolve or are known to be silent", snapshot.Length);
    }
    delete snapshot;
}

void CheckIcons(StringMap icons)
{
    StringMapSnapshot snapshot = icons.Snapshot();
    char icon[64];
    char path[PLATFORM_MAX_PATH];
    int missing;
    for (int i = 0; i < snapshot.Length; i++)
    {
        snapshot.GetKey(i, icon, sizeof(icon));
        FormatEx(path, sizeof(path), "materials/hud/leaderboard_class_%s.vmt", icon);
        if (!FileExists(path, true))
        {
            missing++;
            Result("WARN", "class-icon", "%s has no icon file (players download it from the mission's server, or it shows blank)", icon);
        }
    }
    if (missing == 0)
    {
        Result("PASS", "class-icon", "all %d class icons exist", snapshot.Length);
    }
    delete snapshot;
}

char g_MvmSounds[][] =
{
    "MVM.GiantHeavyLoop",
    "MVM.GiantSoldierLoop",
    "MVM.GiantPyroLoop",
    "MVM.GiantDemomanLoop",
    "MVM.GiantScoutLoop",
    "MVM.GiantHeavyStep",
    "MVM.GiantSoldierStep",
    "MVM.GiantPyroStep",
    "MVM.GiantDemomanStep",
    "MVM.GiantScoutStep",
    "MVM.BotStep",
    "MVM.GiantCommonExplodes",
    "MVM.SentryBusterLoop",
    "MVM.SentryBusterIntro",
    "MVM.SentryBusterExplode",
    "MVM.SentryBusterSpin",
    "MVM.SentryBusterStep",
    "MVM.TankEngineLoop",
    "MVM.TankStart",
    "MVM.TankExplodes",
    "MVM.TankDeploy",
    "MVM.BombWarning",
    "MVM.Warning",
    "MVM.DeployBombGiant",
    "MVM.DeployBombSmall",
    "MVM.MoneyPickup",
    "MVM.MoneyVanish",
    "MVM.PlayerUpgraded",
    "Announcer.MVM_Get_To_Upgrade"
};

char g_RobotModelList[][] =
{
    "models/bots/scout/bot_scout.mdl",
    "models/bots/soldier/bot_soldier.mdl",
    "models/bots/pyro/bot_pyro.mdl",
    "models/bots/demo/bot_demo.mdl",
    "models/bots/heavy/bot_heavy.mdl",
    "models/bots/engineer/bot_engineer.mdl",
    "models/bots/medic/bot_medic.mdl",
    "models/bots/sniper/bot_sniper.mdl",
    "models/bots/spy/bot_spy.mdl",
    "models/bots/scout_boss/bot_scout_boss.mdl",
    "models/bots/soldier_boss/bot_soldier_boss.mdl",
    "models/bots/pyro_boss/bot_pyro_boss.mdl",
    "models/bots/demo_boss/bot_demo_boss.mdl",
    "models/bots/heavy_boss/bot_heavy_boss.mdl",
    "models/bots/demo/bot_sentry_buster.mdl",
    "models/bots/boss_bot/boss_tank.mdl",
    "models/props_td/atom_bomb.mdl"
};

void CheckMvmSounds()
{
    int missing;
    char list[512];
    for (int i = 0; i < sizeof(g_MvmSounds); i++)
    {
        if (!SoundResolves(g_MvmSounds[i]))
        {
            missing++;
            if (list[0] != '\0')
            {
                StrCat(list, sizeof(list), ", ");
            }
            StrCat(list, sizeof(list), g_MvmSounds[i]);
        }
    }
    if (missing == 0)
    {
        Result("PASS", "mvm-sounds", "all %d MvM game sounds resolve", sizeof(g_MvmSounds));
    }
    else
    {
        Result(g_StaticOnly ? "INFO" : "FAIL", "mvm-sounds", "%d of %d do not resolve: %s", missing, sizeof(g_MvmSounds), list);
    }
}

// A normal map run as AOT gets its robot models from the game only when the
// first wave comes, so they are looked at again then.
void CheckModelsLate()
{
    g_ModelsPending = false;
    int notPrecached;
    char list[512];
    for (int i = 0; i < sizeof(g_RobotModelList); i++)
    {
        if (FileExists(g_RobotModelList[i], true) && !IsModelPrecached(g_RobotModelList[i]))
        {
            notPrecached++;
            if (strlen(list) < sizeof(list) - 80)
            {
                Format(list, sizeof(list), "%s%s%s", list, list[0] != '\0' ? ", " : "", g_RobotModelList[i]);
            }
        }
    }
    if (notPrecached == 0)
    {
        Result("PASS", "robot-model", "all %d robot models are precached once the first wave is on", sizeof(g_RobotModelList));
    }
    else
    {
        Result("WARN", "robot-model", "%d still not precached 10 s into the first wave (fine if the mission has no such robot): %s", notPrecached, list);
    }
}

void CheckModels()
{
    g_ModelsPending = false;
    int missingFiles;
    int notPrecached;
    char list[512];
    for (int i = 0; i < sizeof(g_RobotModelList); i++)
    {
        if (!FileExists(g_RobotModelList[i], true))
        {
            missingFiles++;
            Result("FAIL", "robot-model", "%s is missing", g_RobotModelList[i]);
            continue;
        }
        if (!IsModelPrecached(g_RobotModelList[i]))
        {
            notPrecached++;
            if (list[0] != '\0')
            {
                StrCat(list, sizeof(list), ", ");
            }
            StrCat(list, sizeof(list), g_RobotModelList[i]);
        }
    }
    if (missingFiles == 0 && notPrecached == 0)
    {
        Result("PASS", "robot-model", "all %d robot models exist and are precached", sizeof(g_RobotModelList));
    }
    else if (notPrecached > 0 && !g_StaticOnly)
    {
        Info("%d robot models are not precached at map start; looked at again when the first wave is on", notPrecached);
        g_ModelsPending = true;
    }
    else if (notPrecached > 0)
    {
        Result("WARN", "robot-model", "%d not precached at map start: %s", notPrecached, list);
    }
}
