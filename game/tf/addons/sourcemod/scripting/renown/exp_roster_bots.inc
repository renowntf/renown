#if defined _RENOWN_EXP_ROSTER_BOTS_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_ROSTER_BOTS_INCLUDED

// The Full Roster's robots: every robot in Renown's collection. The Tank has
// its own file (exp_roster_tank.inc). Most are TF2's own templates from
// robot_standard.pop and robot_giant.pop, which every server has; the rest
// are a template with a new name, or a few keys of their own. A robot's
// Name is what the collection counts, so it matches the robot's name there.
// Each entry is the inside of one TFBot block.

// Robots, from weak to tough: each batch features the next 3, and the rest
// of its robots are a random pick from all of them. The game-data test
// exp-roster-plugin.test.ts checks these lists against the collection.
char g_RenownRosterRobots[][] =
{
    "Class Scout",
    "Class Pyro",
    "Template T_TFBot_Heavyweapons_Heavyweight_Champ",
    "Class Soldier",
    "Class Demoman",
    "Template T_TFBot_Scout_Sandman",
    "Class Heavyweapons",
    "Template T_TFBot_Heavyweapons_Gnome",
    "Template T_TFBot_Sniper_Huntsman",
    "Template T_TFBot_Pyro_Flaregun",
    "Template T_TFBot_Demoman_Knight",
    "Template T_TFBot_Medic_QuickFix",
    "Template T_TFBot_Scout_Shortstop",
    "Template T_TFBot_Heavyweapons_Shotgun",
    "Template T_TFBot_Scout_FAN",
    "Template T_TFBot_Demo_Burst",
    "Template T_TFBot_Soldier_RocketShotgun",
    "Template T_TFBot_Scout_Sandman_FastCharge",
    "Template T_TFBot_Soldier_Buff_Banner",
    "Template T_TFBot_ScorchShot_FastShot",
    "Template T_TFBot_Heavyweapons_Shotgun Name \"Shotgun Heavy\"",
    "Template T_TFBot_Soldier_RocketPush",
    "Template T_TFBot_ScorchShot",
    "Template T_TFBot_Medic",
    "Template T_TFBot_Soldier_Extended_Battalion",
    "Template T_TFBot_Soldier_Extended_Buff_Banner",
    "Class Medic",
    "Template T_TFBot_Soldier_Extended_Concheror",
    "Template T_TFBot_Demoman_Samurai",
    "Class Heavyweapons Name \"Deflector Heavy\" ClassIcon heavy_deflector Skill Hard Item Deflector WeaponRestrictions PrimaryOnly ItemAttributes { ItemName Deflector \"attack projectiles\" 1 }",
    "Class Scout Name \"Crit Scout\" Skill Expert Attributes AlwaysCrit",
    "Class Pyro Name \"Crit Pyro\" Skill Expert Attributes AlwaysCrit",
    "Class Soldier Name \"Direct Hit Soldier\" Skill Normal Item \"The Direct Hit\" Attributes AlwaysCrit",
    "Class Soldier Name \"Crit Soldier\" Skill Expert Attributes AlwaysCrit",
    "Class Demoman Name \"Crit Demo\" Skill Expert Attributes AlwaysCrit",
    "Class Heavyweapons Name \"Crit Heavy\" Skill Expert Attributes AlwaysCrit"
};

// Giants, from weak to tough: each comes once in a loop of the batches.
char g_RenownRosterGiants[][] =
{
    "Template T_TFBot_Heavyweapons_Fist",
    "Template T_TFBot_Giant_Scout_Fast",
    "Template T_TFBot_Heavy_IronFist_Airblast",
    "Template T_TFBot_Sniper_Huntsman_Spammer",
    "Template T_TFBot_Giant_Scout_Baseball",
    "Template T_TFBot_Giant_Scout",
    "Template T_TFBot_Giant_Scout_FAN",
    "Template T_TFBot_Giant_Scout_Jumping_Sandman",
    "Template T_TFBot_Giant_Pyro",
    "Template T_TFBot_Giant_Scout_Baseball_Armored",
    "Template T_TFBot_Giant_Pyro_Flare_Spammer",
    "Template T_TFBot_Giant_Demo_RapidFire",
    "Template T_TFBot_Giant_DemoMan_PrinceTavish",
    "Template T_TFBot_Giant_Soldier",
    "Template T_TFBot_Giant_Demo_Burst",
    "Template T_TFBot_Giant_Medic",
    "Template T_TFBot_Giant_Soldier_Extended_Buff_Banner",
    "Template T_TFBot_Giant_Soldier_Extended_Battalion",
    "Template T_TFBot_Giant_Soldier_RocketPush",
    "Template T_TFBot_Giant_Soldier_Extended_Concheror",
    "Template T_TFBot_Giant_Soldier_RocketShotgun",
    "Template T_TFBot_Giant_Soldier_Spammer",
    "Template T_TFBot_Giant_Soldier_Spammer_Reload",
    "Template T_TFBot_Giant_Soldier_SlowBarrage",
    "Template T_TFBot_Giant_Heavyweapons_Shotgun",
    "Template T_TFBot_Giant_Heavyweapons",
    "Template T_TFBot_Giant_Heavyweapons_Deflector",
    "Template T_TFBot_Giant_Heavyweapons_HealOnKill Name \"Giant Heal-On-Kill Heavy\" Health 5500",
    "Template T_TFBot_Giant_Soldier_SlowBarrage Name \"Major Crits\" Attributes AlwaysCrit",
    "Template T_TFBot_Giant_Soldier_Crit"
};

// Bosses, from weak to tough: each has its own batch.
char g_RenownRosterBosses[][] =
{
    "Template T_TFBot_Giant_Metalbeard",
    "Template T_TFBot_Chief_Demo_Atomic",
    "Template T_TFBot_Chief_Soldier_RocketPush",
    "Template T_TFBot_Chief_Gauntlet",
    "Template T_TFBot_Chief_Soldier"
};

// Snipers, for the sniper mission and one batch each.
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

// Every robot the roster sends, the Tank not counted.
int CountRenownRosterRobots()
{
    return sizeof(g_RenownRosterRobots) + sizeof(g_RenownRosterGiants) + sizeof(g_RenownRosterBosses) + sizeof(g_RenownRosterSnipers) + 3;
}

// ---- The batches -----------------------------------------------------------
// TF2's endless mode plays them in a loop, harder every time round. Each is
// a quiet checkpoint of the one wave (one_wave.inc). Many normal robots and
// a few giants as bosses (#88). One loop sends every robot at least once
// (#256): the lists are dealt out in order, the weak ones first, and the
// rest of a batch is a random pick from every robot. The robots' MaxActive
// is above TF2's own limit, so tf_mvm_max_invaders (22) sets how many fight
// at the same time.

#define RENOWN_ROSTER_ROBOT_ACTIVE 32
// Each batch features this many kinds of robot, this many of each. 12
// batches of 3 are the 36 robots.
#define RENOWN_ROSTER_FEATURED 3
#define RENOWN_ROSTER_FEATURED_COUNT 4
#define RENOWN_ROSTER_ROBOT_CASH 10
#define RENOWN_ROSTER_GIANT_CASH 75
#define RENOWN_ROSTER_BOSS_CASH 300
int g_RenownRosterRobotCount[RENOWN_ROSTER_BATCHES] = { 40, 40, 45, 45, 50, 50, 55, 60, 60, 65, 70, 75 };
// The giants of each batch, dealt in order: 30 in all, each once.
int g_RenownRosterGiantCount[RENOWN_ROSTER_BATCHES] = { 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4 };
int g_RenownRosterGiantActive[RENOWN_ROSTER_BATCHES] = { 1, 1, 1, 1, 1, 1, 2, 2, 2, 2, 2, 2 };
// The batch of each boss: away from Renown's own bosses on every 4th.
int g_RenownRosterBossBatch[sizeof(g_RenownRosterBosses)] = { 6, 7, 9, 10, 11 };
// One of each sniper kind comes with the robots too, in every 4th batch: the
// sniper mission picks at random.
#define RENOWN_ROSTER_SNIPER_EVERY 4

// How many giants the batches before this one sent.
int CountRenownRosterGiantsBefore(int batch)
{
    int giants;
    for (int index = 0; index < batch - 1; index++)
    {
        giants += g_RenownRosterGiantCount[index];
    }
    return giants;
}

// The head of a WaveSpawn; the caller writes who comes and closes it.
void OpenRenownRosterSpawn(File file, const char[] name, int spots, int total, int active, int group, int before, int between, int cash)
{
    file.WriteLine("\t\tWaveSpawn");
    file.WriteLine("\t\t{");
    file.WriteLine("\t\t\tName \"%s\"", name);
    // The Tank has a track, not a spawn.
    if (spots < RENOWN_ROSTER_KINDS)
    {
        WriteRenownRosterSpots(file, spots, "\t\t\t");
    }
    file.WriteLine("\t\t\tTotalCount %d", total);
    file.WriteLine("\t\t\tMaxActive %d", active);
    file.WriteLine("\t\t\tSpawnCount %d", group);
    file.WriteLine("\t\t\tWaitBeforeStarting %d", before);
    file.WriteLine("\t\t\tWaitBetweenSpawns %d", between);
    file.WriteLine("\t\t\tTotalCurrency %d", cash);
}

void WriteRenownRosterBatch(File file, int batch)
{
    int index = batch - 1;
    file.WriteLine("\tWave");
    file.WriteLine("\t{");
    WriteRenownRosterOutputs(file);
    char name[32];
    // The batch's own robots first, so the wave bar shows them.
    for (int slot = 0; slot < RENOWN_ROSTER_FEATURED; slot++)
    {
        FormatEx(name, sizeof(name), "roster_robot_%d", slot + 1);
        OpenRenownRosterSpawn(file, name, RENOWN_ROSTER_MAIN, RENOWN_ROSTER_FEATURED_COUNT, RENOWN_ROSTER_FEATURED_COUNT, 2, slot * 6, 6, RENOWN_ROSTER_ROBOT_CASH * RENOWN_ROSTER_FEATURED_COUNT);
        file.WriteLine("\t\t\tTFBot { %s }", g_RenownRosterRobots[index * RENOWN_ROSTER_FEATURED + slot]);
        file.WriteLine("\t\t}");
    }
    int others = g_RenownRosterRobotCount[index] - RENOWN_ROSTER_FEATURED * RENOWN_ROSTER_FEATURED_COUNT;
    OpenRenownRosterSpawn(file, "roster_robots", RENOWN_ROSTER_MAIN, others, RENOWN_ROSTER_ROBOT_ACTIVE, batch < 5 ? 3 : 4, 0, 3, RENOWN_ROSTER_ROBOT_CASH * others);
    WriteRenownRosterChoice(file, g_RenownRosterRobots, sizeof(g_RenownRosterRobots), batch);
    file.WriteLine("\t\t}");
    // Giants one after another: each waits for the one that many before it.
    int first = CountRenownRosterGiantsBefore(batch);
    for (int giant = 0; giant < g_RenownRosterGiantCount[index]; giant++)
    {
        int active = g_RenownRosterGiantActive[index];
        FormatEx(name, sizeof(name), "roster_giant_%d", giant + 1);
        OpenRenownRosterSpawn(file, name, RENOWN_ROSTER_MAIN, 1, 1, 1, giant < active ? 15 + 25 * giant : 25, 0, RENOWN_ROSTER_GIANT_CASH);
        if (giant >= active)
        {
            file.WriteLine("\t\t\tWaitForAllDead \"roster_giant_%d\"", giant - active + 1);
        }
        file.WriteLine("\t\t\tTFBot { %s }", g_RenownRosterGiants[first + giant]);
        file.WriteLine("\t\t}");
    }
    int sniper = batch / RENOWN_ROSTER_SNIPER_EVERY - 1;
    if (batch % RENOWN_ROSTER_SNIPER_EVERY == 0 && sniper < sizeof(g_RenownRosterSnipers))
    {
        OpenRenownRosterSpawn(file, "roster_sniper", RENOWN_ROSTER_SNIPER, 1, 1, 1, 30, 0, RENOWN_ROSTER_ROBOT_CASH);
        file.WriteLine("\t\t\tTFBot { %s }", g_RenownRosterSnipers[sniper]);
        file.WriteLine("\t\t}");
    }
    for (int boss = 0; boss < sizeof(g_RenownRosterBosses); boss++)
    {
        if (g_RenownRosterBossBatch[boss] != batch)
        {
            continue;
        }
        OpenRenownRosterSpawn(file, "roster_boss", RENOWN_ROSTER_MAIN, 1, 1, 1, 40, 0, RENOWN_ROSTER_BOSS_CASH);
        file.WriteLine("\t\t\tTFBot { %s }", g_RenownRosterBosses[boss]);
        file.WriteLine("\t\t}");
    }
    if (batch == RENOWN_ROSTER_TANK_BATCH && g_RenownRosterTank)
    {
        WriteRenownRosterTank(file);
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
