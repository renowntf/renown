#if defined _RENOWN_GAUNTLET_RULES_INCLUDED
    #endinput
#endif
#define _RENOWN_GAUNTLET_RULES_INCLUDED

// Gauntlet: the pure rules. Every number comes in as a parameter, so the unit
// tests (gauntlet_tests.inc) check them without players. The state that feeds
// them is in gauntlet.inc.

// The squad: party 1 to 6 (Big Squad is not offered).
#define RENOWN_GAUNTLET_SQUAD_MAX 6
// Stars: one for every five waves cleared, at most five. Depth, not time.
#define RENOWN_GAUNTLET_WAVES_PER_STAR 5
#define RENOWN_GAUNTLET_MAX_STARS 5

// Stars for a run that cleared this many waves.
int RenownGauntletStars(int waves)
{
    if (waves <= 0)
    {
        return 0;
    }
    int stars = waves / RENOWN_GAUNTLET_WAVES_PER_STAR;
    return stars > RENOWN_GAUNTLET_MAX_STARS ? RENOWN_GAUNTLET_MAX_STARS : stars;
}

// Threat rises by one with every cleared wave and never falls: wave 1 is
// Threat 1, the wave after six clears is Threat 7.
int RenownGauntletThreat(int wavesCleared)
{
    return wavesCleared > 0 ? wavesCleared + 1 : 1;
}

// Every `every`-th wave a Halloween boss joins: waves 5, 10, 15 at 5.
bool RenownGauntletIsBossWave(int wave, int every)
{
    return every > 0 && wave > 0 && wave % every == 0;
}

// A wipe with this many Spare Parts: the parts left after it, or -1 when the
// run is over (a wipe with none left ends it).
int RenownGauntletPartsAfterWipe(int parts)
{
    return parts > 0 ? parts - 1 : -1;
}

// The XP a merc is paid when their run ends: per wave they cleared, and more
// per boss wave among them. The playlist multiplier is put on after.
int RenownGauntletRunXp(int waves, int bossWaves, int waveXp, int bossXp)
{
    if (waves < 0)
    {
        waves = 0;
    }
    if (bossWaves < 0)
    {
        bossWaves = 0;
    }
    return SaturatingAdd(SaturatingMultiply(waves, waveXp), SaturatingMultiply(bossWaves, bossXp));
}

int SaturatingMultiply(int value, int factor)
{
    if (value <= 0 || factor <= 0)
    {
        return 0;
    }
    if (value > 2147483647 / factor)
    {
        return 2147483647;
    }
    return value * factor;
}

// "I", "II", "III": the level a perk is at, as on the pick page.
void FormatRenownGauntletLevel(int level, char[] buffer, int maxlen)
{
    switch (level)
    {
        case 1: strcopy(buffer, maxlen, "I");
        case 2: strcopy(buffer, maxlen, "II");
        case 3: strcopy(buffer, maxlen, "III");
        case 4: strcopy(buffer, maxlen, "IV");
        case 5: strcopy(buffer, maxlen, "V");
        default: IntToString(level, buffer, maxlen);
    }
}

// A perk's share per level, as a multiplier: 1 + step x level.
float RenownGauntletScale(float step, int level)
{
    return 1.0 + step * float(level > 0 ? level : 0);
}
