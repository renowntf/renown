#if defined _RENOWN_NAV_MARKER_INCLUDED
    #endinput
#endif
#define _RENOWN_NAV_MARKER_INCLUDED

// Keeps two route searches out of each other's notes (#343).
//
// A route search over the nav mesh stamps every area it visits with the
// number of that search, so "my number is on it" means "already on my list".
// TF2's bots and the CBaseNPC extension (Defender Bots) both stamp the same
// areas, but each counts its own searches, and both count from 1. When one
// reaches a number the other left on an area, it takes that area for its own,
// follows the other search's old links, and its list can become a ring: the
// search never ends and the watchdog stops the server mid-match.
//
// So TF2's counter moves to the upper half of its 32 bits, and CBaseNPC keeps
// the lower half. They meet again only after two billion searches, and every
// map start checks. The number itself means nothing: only "equal or not" does.

#define RENOWN_NAV_MARKER_GAMEDATA "renown.navmarker"
#define RENOWN_NAV_MARKER_SYMBOL "CNavArea::m_masterMarker"
#define RENOWN_NAV_MARKER_UPPER_HALF 0x80000000

Address g_RenownNavMarker = Address_Null;
bool g_RenownNavMarkerLogged;

// On plugin start and on every map start: no search runs then.
void SeparateRenownNavMarker()
{
    if (g_RenownNavMarker == Address_Null && !FindRenownNavMarker())
    {
        if (!g_RenownNavMarkerLogged)
        {
            g_RenownNavMarkerLogged = true;
            LogMessage("Renown nav search: TF2's search counter was not found (gamedata/%s.txt), so TF2's bots and CBaseNPC still share numbers",
                RENOWN_NAV_MARKER_GAMEDATA);
        }
        return;
    }
    int before = LoadFromAddress(g_RenownNavMarker, NumberType_Int32);
    bool moved = RaiseRenownNavMarker();
    if (moved || !g_RenownNavMarkerLogged)
    {
        g_RenownNavMarkerLogged = true;
        LogMessage("Renown nav search: TF2's bots and CBaseNPC number their searches apart (TF2's counter was 0x%08X, now 0x%08X)",
            before, LoadFromAddress(g_RenownNavMarker, NumberType_Int32));
    }
}

bool FindRenownNavMarker()
{
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), "gamedata/%s.txt", RENOWN_NAV_MARKER_GAMEDATA);
    if (!FileExists(path))
    {
        // Checked first so SourceMod does not log its own parse error too.
        return false;
    }
    GameData gamedata = new GameData(RENOWN_NAV_MARKER_GAMEDATA);
    if (gamedata == null)
    {
        return false;
    }
    g_RenownNavMarker = gamedata.GetMemSig(RENOWN_NAV_MARKER_SYMBOL);
    delete gamedata;
    return g_RenownNavMarker != Address_Null;
}

// True when the counter was in the lower half and moved. The new number is on
// no area: nothing has counted that far.
bool RaiseRenownNavMarker()
{
    int marker = LoadFromAddress(g_RenownNavMarker, NumberType_Int32);
    if ((marker & RENOWN_NAV_MARKER_UPPER_HALF) != 0)
    {
        return false;
    }
    StoreToAddress(g_RenownNavMarker, marker | RENOWN_NAV_MARKER_UPPER_HALF, NumberType_Int32, false);
    return true;
}

#if defined RENOWN_TESTS
public void RenownTest_NavMarker()
{
    if (g_RenownNavMarker == Address_Null)
    {
        // The Windows server has no symbols to find the counter by.
        AssertFalse("a Linux server finds the counter", FileExists("bin/server_srv.so"));
        return;
    }
    int live = LoadFromAddress(g_RenownNavMarker, NumberType_Int32);
    AssertTrue("the counter is in the upper half", (live & RENOWN_NAV_MARKER_UPPER_HALF) != 0);

    // A counter back at 5, as on a fresh server. Put back before any bot runs.
    StoreToAddress(g_RenownNavMarker, 5, NumberType_Int32, false);
    bool moved = RaiseRenownNavMarker();
    int raised = LoadFromAddress(g_RenownNavMarker, NumberType_Int32);
    bool again = RaiseRenownNavMarker();
    StoreToAddress(g_RenownNavMarker, live, NumberType_Int32, false);

    AssertTrue("a low counter moves", moved);
    AssertEq("it keeps its count", raised, RENOWN_NAV_MARKER_UPPER_HALF | 5);
    AssertFalse("a raised counter stays", again);
}
#endif
