#if defined _RENOWN_EXP_ROSTER_BOTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_ROSTER_BOTS_INCLUDED

// The Full Roster's robots: every robot in Renown's collection (the Tank
// aside, Expeditions have none). Most are TF2's own templates from
// robot_standard.pop and robot_giant.pop, which every server has; the rest
// are a template with a new name, or a few keys of their own. A robot's
// Name is what the collection counts, so it matches the robot's name there.
// Each entry is the inside of one TFBot block.

// Robots: one is picked at random for every spawn.
char g_RenownRosterRobots[][] =
{
    "Class Scout",
    "Template T_TFBot_Scout_Shortstop",
    "Template T_TFBot_Scout_FAN",
    "Template T_TFBot_Scout_Sandman",
    "Template T_TFBot_Scout_Sandman_FastCharge",
    "Class Scout Name \"Crit Scout\" Skill Expert Attributes AlwaysCrit",
    "Class Soldier",
    "Class Soldier Name \"Crit Soldier\" Skill Expert Attributes AlwaysCrit",
    "Class Soldier Name \"Direct Hit Soldier\" Skill Normal Item \"The Direct Hit\" Attributes AlwaysCrit",
    "Template T_TFBot_Soldier_RocketShotgun",
    "Template T_TFBot_Soldier_RocketPush",
    "Template T_TFBot_Soldier_Buff_Banner",
    "Template T_TFBot_Soldier_Extended_Battalion",
    "Template T_TFBot_Soldier_Extended_Buff_Banner",
    "Template T_TFBot_Soldier_Extended_Concheror",
    "Class Pyro",
    "Class Pyro Name \"Crit Pyro\" Skill Expert Attributes AlwaysCrit",
    "Template T_TFBot_Pyro_Flaregun",
    "Template T_TFBot_ScorchShot",
    "Template T_TFBot_ScorchShot_FastShot",
    "Class Demoman",
    "Class Demoman Name \"Crit Demo\" Skill Expert Attributes AlwaysCrit",
    "Template T_TFBot_Demo_Burst",
    "Template T_TFBot_Demoman_Knight",
    "Template T_TFBot_Demoman_Samurai",
    "Class Heavyweapons",
    "Class Heavyweapons Name \"Crit Heavy\" Skill Expert Attributes AlwaysCrit",
    "Class Heavyweapons Name \"Deflector Heavy\" ClassIcon heavy_deflector Skill Hard Item Deflector WeaponRestrictions PrimaryOnly ItemAttributes { ItemName Deflector \"attack projectiles\" 1 }",
    "Template T_TFBot_Heavyweapons_Shotgun",
    "Template T_TFBot_Heavyweapons_Shotgun Name \"Shotgun Heavy\"",
    "Template T_TFBot_Heavyweapons_Heavyweight_Champ",
    "Template T_TFBot_Heavyweapons_Gnome",
    "Class Medic",
    "Template T_TFBot_Medic",
    "Template T_TFBot_Medic_QuickFix",
    "Template T_TFBot_Sniper_Huntsman"
};

// Giants: up to a few at a time, more as the run goes on.
char g_RenownRosterGiants[][] =
{
    "Template T_TFBot_Giant_Scout",
    "Template T_TFBot_Giant_Scout_Fast",
    "Template T_TFBot_Giant_Scout_FAN",
    "Template T_TFBot_Giant_Scout_Baseball",
    "Template T_TFBot_Giant_Scout_Baseball_Armored",
    "Template T_TFBot_Giant_Scout_Jumping_Sandman",
    "Template T_TFBot_Giant_Soldier",
    "Template T_TFBot_Giant_Soldier_Crit",
    "Template T_TFBot_Giant_Soldier_Spammer",
    "Template T_TFBot_Giant_Soldier_Spammer_Reload",
    "Template T_TFBot_Giant_Soldier_RocketShotgun",
    "Template T_TFBot_Giant_Soldier_RocketPush",
    "Template T_TFBot_Giant_Soldier_SlowBarrage",
    "Template T_TFBot_Giant_Soldier_SlowBarrage Name \"Major Crits\" Attributes AlwaysCrit",
    "Template T_TFBot_Giant_Soldier_Extended_Battalion",
    "Template T_TFBot_Giant_Soldier_Extended_Buff_Banner",
    "Template T_TFBot_Giant_Soldier_Extended_Concheror",
    "Template T_TFBot_Giant_Pyro",
    "Template T_TFBot_Giant_Pyro_Flare_Spammer",
    "Template T_TFBot_Giant_Demo_RapidFire",
    "Template T_TFBot_Giant_Demo_Burst",
    "Template T_TFBot_Giant_DemoMan_PrinceTavish",
    "Template T_TFBot_Giant_Heavyweapons",
    "Template T_TFBot_Giant_Heavyweapons_Deflector",
    "Template T_TFBot_Giant_Heavyweapons_Shotgun",
    "Template T_TFBot_Giant_Heavyweapons_HealOnKill Name \"Giant Heal-On-Kill Heavy\" Health 5500",
    "Template T_TFBot_Heavyweapons_Fist",
    "Template T_TFBot_Heavy_IronFist_Airblast",
    "Template T_TFBot_Giant_Medic",
    "Template T_TFBot_Sniper_Huntsman_Spammer"
};

// Bosses: one in each round of the roster's batches.
char g_RenownRosterBosses[][] =
{
    "Template T_TFBot_Chief_Gauntlet",
    "Template T_TFBot_Chief_Soldier",
    "Template T_TFBot_Chief_Soldier_RocketPush",
    "Template T_TFBot_Chief_Demo_Atomic",
    "Template T_TFBot_Giant_Metalbeard"
};

// Snipers, for the sniper mission.
char g_RenownRosterSnipers[][] =
{
    "Template T_TFBot_Sniper",
    "Template T_TFBot_Sniper_Razorback",
    "Template T_TFBot_Sniper_Sydney_Sleeper"
};

// The rest come by mission: the Sentry Buster, the Spy and the Engineer.
#define RENOWN_ROSTER_BUSTER_BOT "Template T_TFBot_SentryBuster"
#define RENOWN_ROSTER_SPY_BOT "Template T_TFBot_Spy"
#define RENOWN_ROSTER_ENGINEER_BOT "Template T_TFBot_Engineer_Sentry_Teleporter"

// Every robot the roster can send. The Tank is the one robot it leaves out.
stock int CountRenownRosterRobots()
{
    return sizeof(g_RenownRosterRobots) + sizeof(g_RenownRosterGiants) + sizeof(g_RenownRosterBosses) + sizeof(g_RenownRosterSnipers) + 3;
}

// ---- The batches -----------------------------------------------------------
// TF2's endless mode plays them in a loop, harder every time round. Each is
// a quiet checkpoint of the one wave (one_wave.inc). Many normal robots and
// a few giants as bosses (#88). The robots' MaxActive is above any server's
// robots at once, so tf_mvm_max_invaders, which follows the mercs there
// (exp_threat.inc), sets how many fight at once.

#define RENOWN_ROSTER_ROBOT_ACTIVE 32
int g_RenownRosterRobotCount[RENOWN_ROSTER_BATCHES] = { 40, 45, 50, 55, 60, 65, 70, 75 };
int g_RenownRosterGiantCount[RENOWN_ROSTER_BATCHES] = { 1, 1, 1, 2, 2, 2, 3, 3 };
int g_RenownRosterGiantActive[RENOWN_ROSTER_BATCHES] = { 1, 1, 1, 1, 1, 2, 2, 2 };

void WriteRenownRosterBatch(File file, int batch)
{
    int index = batch - 1;
    file.WriteLine("\tWave");
    file.WriteLine("\t{");
    WriteRenownRosterOutputs(file);
    file.WriteLine("\t\tWaveSpawn");
    file.WriteLine("\t\t{");
    file.WriteLine("\t\t\tName \"roster_robots\"");
    WriteRenownRosterSpots(file, RENOWN_ROSTER_MAIN, "\t\t\t");
    file.WriteLine("\t\t\tTotalCount %d", g_RenownRosterRobotCount[index]);
    file.WriteLine("\t\t\tMaxActive %d", RENOWN_ROSTER_ROBOT_ACTIVE);
    file.WriteLine("\t\t\tSpawnCount %d", batch < 4 ? 3 : 4);
    file.WriteLine("\t\t\tWaitBeforeStarting 0");
    file.WriteLine("\t\t\tWaitBetweenSpawns 3");
    file.WriteLine("\t\t\tTotalCurrency %d", 10 * g_RenownRosterRobotCount[index]);
    WriteRenownRosterChoice(file, g_RenownRosterRobots, sizeof(g_RenownRosterRobots), batch);
    file.WriteLine("\t\t}");
    file.WriteLine("\t\tWaveSpawn");
    file.WriteLine("\t\t{");
    file.WriteLine("\t\t\tName \"roster_giants\"");
    WriteRenownRosterSpots(file, RENOWN_ROSTER_MAIN, "\t\t\t");
    file.WriteLine("\t\t\tTotalCount %d", g_RenownRosterGiantCount[index]);
    file.WriteLine("\t\t\tMaxActive %d", g_RenownRosterGiantActive[index]);
    file.WriteLine("\t\t\tSpawnCount 1");
    file.WriteLine("\t\t\tWaitBeforeStarting 15");
    file.WriteLine("\t\t\tWaitBetweenSpawns 25");
    file.WriteLine("\t\t\tTotalCurrency %d", 75 * g_RenownRosterGiantCount[index]);
    WriteRenownRosterChoice(file, g_RenownRosterGiants, sizeof(g_RenownRosterGiants), batch);
    file.WriteLine("\t\t}");
    if (batch == RENOWN_ROSTER_BOSS_BATCH)
    {
        file.WriteLine("\t\tWaveSpawn");
        file.WriteLine("\t\t{");
        file.WriteLine("\t\t\tName \"roster_boss\"");
        WriteRenownRosterSpots(file, RENOWN_ROSTER_MAIN, "\t\t\t");
        file.WriteLine("\t\t\tTotalCount 1");
        file.WriteLine("\t\t\tMaxActive 1");
        file.WriteLine("\t\t\tSpawnCount 1");
        file.WriteLine("\t\t\tWaitBeforeStarting 40");
        file.WriteLine("\t\t\tTotalCurrency 300");
        WriteRenownRosterChoice(file, g_RenownRosterBosses, sizeof(g_RenownRosterBosses), batch);
        file.WriteLine("\t\t}");
    }
    file.WriteLine("\t}");
}

void WriteRenownRosterChoice(File file, const char[][] bots, int count, int batch)
{
    file.WriteLine("\t\t\tRandomChoice");
    file.WriteLine("\t\t\t{");
    for (int bot = 0; bot < count; bot++)
    {
        if (RenownRosterBotFits(bots[bot], batch))
        {
            file.WriteLine("\t\t\t\tTFBot { %s }", bots[bot]);
        }
    }
    file.WriteLine("\t\t\t}");
}

// The first batches are a warm-up: no robot that always crits, so a merc
// has time to buy upgrades before the crit robots come (#145).
#define RENOWN_ROSTER_CALM_BATCHES 2

bool RenownRosterBotFits(const char[] bot, int batch)
{
    return batch > RENOWN_ROSTER_CALM_BATCHES || StrContains(bot, "AlwaysCrit") == -1;
}

stock int CountRenownRosterCritBots(const char[][] bots, int count)
{
    int crits;
    for (int bot = 0; bot < count; bot++)
    {
        if (!RenownRosterBotFits(bots[bot], 1))
        {
            crits++;
        }
    }
    return crits;
}

// Missions run the whole time: they start at the first batch, since TF2's
// HUD stays on wave 1, and wait a while before their first robot: two
// minutes or more, so the first fights are only robots in the open (#145).
void WriteRenownRosterMission(File file, const char[] objective, int spot, int firstWait, int cooldown, int count, const char[] bot)
{
    file.WriteLine("\tMission");
    file.WriteLine("\t{");
    file.WriteLine("\t\tObjective %s", objective);
    WriteRenownRosterSpots(file, spot, "\t\t");
    file.WriteLine("\t\tBeginAtWave 1");
    file.WriteLine("\t\tRunForThisManyWaves 9999");
    file.WriteLine("\t\tInitialCooldown %d", firstWait);
    file.WriteLine("\t\tCooldownTime %d", cooldown);
    file.WriteLine("\t\tDesiredCount %d", count);
    if (bot[0] != '\0')
    {
        file.WriteLine("\t\tTFBot { %s }", bot);
        file.WriteLine("\t}");
        return;
    }
    file.WriteLine("\t\tRandomChoice");
    file.WriteLine("\t\t{");
    for (int sniper = 0; sniper < sizeof(g_RenownRosterSnipers); sniper++)
    {
        file.WriteLine("\t\t\tTFBot { %s }", g_RenownRosterSnipers[sniper]);
    }
    file.WriteLine("\t\t}");
    file.WriteLine("\t}");
}

void WriteRenownRosterMissions(File file)
{
    WriteRenownRosterMission(file, "DestroySentries", RENOWN_ROSTER_MAIN, 0, 35, 1, RENOWN_ROSTER_BUSTER_BOT);
    WriteRenownRosterMission(file, "Sniper", RENOWN_ROSTER_SNIPER, 150, 60, 2, "");
    WriteRenownRosterMission(file, "Spy", RENOWN_ROSTER_SPY, 180, 75, 2, RENOWN_ROSTER_SPY_BOT);
    WriteRenownRosterMission(file, "Engineer", RENOWN_ROSTER_MAIN, 120, 60, 1, RENOWN_ROSTER_ENGINEER_BOT);
}
