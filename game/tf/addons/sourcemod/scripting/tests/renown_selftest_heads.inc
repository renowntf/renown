// Self-test modes: robot heads dropped in play. Test servers only, never
// shipped. Included from renown_selftest_modes.inc.
//
// An entry with "heads" among its parts, such as mvm_decoy@rift+heads#1,
// sets renown_heads_drop_chance 1, so every robot the merc destroys drops its
// head through Renown's own death handler. Renown's "head_drop" trace names
// the skin it read from each dropped head (m_nSkin). Robots are BLU: every
// head must show skin 1, its BLU skin, and a Sentry Buster's skin 0, the only
// skin its model has (renown/heads_props.inc).

int g_HeadsDropped;
int g_HeadsWrongSkin;
char g_HeadsFirstWrong[192];
char g_HeadsSavedChance[16];

// Before the first wave.
void OnHeadsStaticDone()
{
    g_HeadsDropped = 0;
    g_HeadsWrongSkin = 0;
    g_HeadsFirstWrong[0] = '\0';
    g_HeadsSavedChance[0] = '\0';
    if (!g_EntryHeads)
    {
        return;
    }
    ConVar chance = FindConVar("renown_heads_drop_chance");
    if (chance == null)
    {
        Result("FAIL", "heads", "the Renown build has no renown_heads_drop_chance");
        return;
    }
    chance.GetString(g_HeadsSavedChance, sizeof(g_HeadsSavedChance));
    chance.SetString("1");
    Info("heads: renown_heads_drop_chance 1, every robot the merc destroys drops its head");
}

// Renown's "head_drop" trace.
void OnHeadsDropTrace(const char[] detail)
{
    if (!g_EntryHeads)
    {
        return;
    }
    g_HeadsDropped++;
    int want = StrContains(detail, "size=buster ") != -1 ? 0 : 1;
    if (ReadTraceInt(detail, "skin") != want)
    {
        g_HeadsWrongSkin++;
        if (g_HeadsFirstWrong[0] == '\0')
        {
            strcopy(g_HeadsFirstWrong, sizeof(g_HeadsFirstWrong), detail);
        }
    }
    if (g_HeadsDropped == 1)
    {
        Info("heads: the first head dropped in play: %s", detail);
    }
}

// At the end of the map, before its summary line.
void FinishHeadsEntry()
{
    if (!g_EntryHeads)
    {
        return;
    }
    if (g_HeadsDropped == 0)
    {
        Result("FAIL", "heads", "no robot dropped its head with renown_heads_drop_chance 1");
    }
    else if (g_HeadsWrongSkin == 0)
    {
        Result("PASS", "heads", "%d robot heads dropped in play, each with its BLU skin (m_nSkin 1, a Sentry Buster's 0)", g_HeadsDropped);
    }
    else
    {
        Result("FAIL", "heads", "%d of %d robot heads dropped in play with another skin than BLU's; the first: %s", g_HeadsWrongSkin, g_HeadsDropped, g_HeadsFirstWrong);
    }
    ConVar chance = FindConVar("renown_heads_drop_chance");
    if (chance != null && g_HeadsSavedChance[0] != '\0')
    {
        chance.SetString(g_HeadsSavedChance);
    }
}
