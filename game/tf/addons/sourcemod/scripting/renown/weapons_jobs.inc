#if defined _RENOWN_WEAPONS_JOBS_INCLUDED
    #endinput
#endif
#define _RENOWN_WEAPONS_JOBS_INCLUDED

// Weapon mastery: the items that help instead of kill. Each has a job, and
// its steps (packages/game-data/src/weapon-items.ts) count that job:
//   - allies: mercs a banner buffs, each once per time it is blown;
//   - uses: charges, drinks, meals, jumps, launches, cloaks, new buildings;
//   - covered: robots in Jarate or Mad Milk, gassed and lit, or sapped;
//   - saves: deaths cheated (Dead Ringer), backstabs stopped (Razorback);
//   - blocked: damage dodged (Bonk!) or kept off the merc;
//   - boosted: robots destroyed while the item's effect is up;
//   - sentryKills: robots the merc's sentry gun destroyed;
//   - repaired: health put back on buildings;
//   - healing: health from a meal or the Cozy Camper.
// All of it comes from game events, user messages and the condition forwards
// (weapons_jobs_events.inc); nothing is asked for every frame. A use counts
// only while a wave runs.
// Included from weapons.inc.

#define RENOWN_WJ_BANNER (1 << 0)
#define RENOWN_WJ_JAR (1 << 1)
#define RENOWN_WJ_GAS (1 << 2)
#define RENOWN_WJ_SAPPER (1 << 3)
#define RENOWN_WJ_FOOD (1 << 4)
#define RENOWN_WJ_BONK (1 << 5)
// Crit-a-Cola and the Buffalo Steak: mini-crits from the same condition.
#define RENOWN_WJ_MINICRITS (1 << 6)
#define RENOWN_WJ_ROCKET_JUMP (1 << 7)
#define RENOWN_WJ_STICKY_JUMP (1 << 8)
#define RENOWN_WJ_PARACHUTE (1 << 9)
#define RENOWN_WJ_JET (1 << 10)
#define RENOWN_WJ_CHARGE (1 << 11)
#define RENOWN_WJ_SENTRY (1 << 12)
#define RENOWN_WJ_WRANGLER (1 << 13)
#define RENOWN_WJ_REPAIR (1 << 14)
#define RENOWN_WJ_BUILD (1 << 15)
#define RENOWN_WJ_WATCH (1 << 16)
#define RENOWN_WJ_RINGER (1 << 17)
#define RENOWN_WJ_RAZORBACK (1 << 18)
#define RENOWN_WJ_CAMPER (1 << 19)
#define RENOWN_WJ_DARWIN (1 << 20)
// The most one meal heals.
#define RENOWN_WJ_MEAL_MAX 300

// What an item does, by definition index, with its Festive, Botkiller and
// other copies. packages/game-data/tests/weapon-plugin.test.ts checks this
// list against the roster and the steps.
int GetRenownWeaponJobs(int defindex)
{
    switch (defindex)
    {
        // The Buff Banner, the Battalion's Backup, the Concheror.
        case 129, 1001, 226, 354:
            return RENOWN_WJ_BANNER;
        // Mad Milk, Jarate.
        case 222, 1121, 58, 1083, 1105:
            return RENOWN_WJ_JAR;
        // The Gas Passer.
        case 1180:
            return RENOWN_WJ_GAS;
        // The Sapper, the Red-Tape Recorder.
        case 735, 736, 933, 1080, 1102, 810, 831:
            return RENOWN_WJ_SAPPER;
        // The Sandvich, the Dalokohs Bar, the Second Banana.
        case 42, 863, 1002, 159, 433, 1190:
            return RENOWN_WJ_FOOD;
        // Bonk! Atomic Punch.
        case 46, 1145:
            return RENOWN_WJ_BONK;
        // Crit-a-Cola, the Buffalo Steak Sandvich.
        case 163, 311:
            return RENOWN_WJ_MINICRITS;
        // The Rocket Jumper, the Gunboats, the Mantreads.
        case 237, 133, 444:
            return RENOWN_WJ_ROCKET_JUMP;
        // The Sticky Jumper.
        case 265:
            return RENOWN_WJ_STICKY_JUMP;
        // The B.A.S.E. Jumper.
        case 1101:
            return RENOWN_WJ_PARACHUTE;
        // The Thermal Thruster.
        case 1179:
            return RENOWN_WJ_JET;
        // The Chargin' Targe, the Splendid Screen, the Tide Turner and Ali
        // Baba's Wee Booties.
        case 131, 1144, 406, 1099, 405, 608:
            return RENOWN_WJ_CHARGE;
        // The Wrench, the Southern Hospitality, the Eureka Effect.
        case 7, 169, 197, 423, 662, 795, 804, 884, 893, 902, 911, 960, 969, 1071, 1123, 15073, 15074, 15075, 15114, 15139, 15140, 15156, 30758, 155, 589:
            return RENOWN_WJ_SENTRY | RENOWN_WJ_REPAIR;
        // The Jag, the Construction PDA.
        case 329, 25, 737:
            return RENOWN_WJ_SENTRY | RENOWN_WJ_BUILD;
        // The Gunslinger.
        case 142:
            return RENOWN_WJ_SENTRY;
        // The Wrangler.
        case 140, 1086, 30668:
            return RENOWN_WJ_WRANGLER;
        // The Invis Watch, the Cloak and Dagger.
        case 30, 212, 297, 947, 1205, 60:
            return RENOWN_WJ_WATCH;
        // The Dead Ringer.
        case 59:
            return RENOWN_WJ_RINGER;
        // The Razorback.
        case 57:
            return RENOWN_WJ_RAZORBACK;
        // The Cozy Camper.
        case 642:
            return RENOWN_WJ_CAMPER;
        // Darwin's Danger Shield.
        case 231:
            return RENOWN_WJ_DARWIN;
    }
    return 0;
}

// Adds to every item of the loadout that has the job.
void AddRenownWeaponJobCount(int record, const int[] loadout, int loadoutCount, int job, int counter, int amount)
{
    for (int index = 0; index < loadoutCount; index++)
    {
        if ((GetRenownWeaponJobs(loadout[index]) & job) != 0)
        {
            AddRenownWeaponCount(record, loadout[index], counter, amount);
        }
    }
}

// The same for a merc: what they carry is in tf_loadout.inc.
void CountRenownWeaponJob(int client, int job, int counter, int amount)
{
    if (amount <= 0 || !IsRenownWeaponMasteryActive())
    {
        return;
    }
    int record = GetRenownWeaponRecord(client);
    if (record == -1)
    {
        return;
    }
    int loadout[RENOWN_TF_LOADOUT_MAX];
    AddRenownWeaponJobCount(record, loadout, GetRenownWeaponLoadout(client, loadout, sizeof(loadout)), job, counter, amount);
}

// One use of the item, while a wave runs: a merc who jumps or cloaks before
// the wave masters nothing.
void CountRenownWeaponUse(int client, int job)
{
    if (IsRenownMvmWaveRunning())
    {
        CountRenownWeaponJob(client, job, RENOWN_WM_USES, 1);
    }
}

// A robot the merc or their sentry gun destroyed. `active` has the jobs
// whose effect was up (GetRenownWeaponActiveJobs).
void CountRenownWeaponJobKill(int record, int active, bool sentry, bool wrangled, const int[] loadout, int loadoutCount)
{
    if (sentry)
    {
        int jobs = wrangled ? RENOWN_WJ_SENTRY | RENOWN_WJ_WRANGLER : RENOWN_WJ_SENTRY;
        AddRenownWeaponJobCount(record, loadout, loadoutCount, jobs, RENOWN_WM_SENTRY_KILLS, 1);
        return;
    }
    if (active != 0)
    {
        AddRenownWeaponJobCount(record, loadout, loadoutCount, active, RENOWN_WM_BOOSTED, 1);
    }
}

// The meal's healing: the health gained while eating, with what the robots
// took off meanwhile put back.
int GetRenownWeaponMealHealing(int startHealth, int endHealth, int hurt)
{
    int healed = endHealth - startHealth + hurt;
    if (healed < 0)
    {
        return 0;
    }
    return healed > RENOWN_WJ_MEAL_MAX ? RENOWN_WJ_MEAL_MAX : healed;
}

#include "renown/weapons_jobs_events.inc"
