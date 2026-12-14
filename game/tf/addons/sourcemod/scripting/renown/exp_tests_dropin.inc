#if defined _RENOWN_EXP_TESTS_DROPIN_INCLUDED
    #endinput
#endif
#define _RENOWN_EXP_TESTS_DROPIN_INCLUDED

// Expedition drop-in apart from the public listing (exp_public.inc): a
// server that keeps its password with public off still takes a merc
// mid-wave; drop-in off or a private server does not; public on still clears
// the password and drop-in still works. Test build only (exp_tests.inc).

#define RENOWN_DROPIN_TEST_PASSWORD "renown-dropin-test"

// A new connection: a stand-in merc on no team yet.
int CreateRenownDropInTestMerc(const char[] suffix)
{
    OpenRenownTestRed();
    char name[MAX_NAME_LENGTH];
    FormatEx(name, sizeof(name), "%s Drop-in %s", RENOWN_TEST_MERC_NAME, suffix);
    int merc = CreateFakeClient(name);
    if (merc > 0)
    {
        g_StateLoaded[merc] = true;
    }
    return merc;
}

// Two rules ticks as a player sees them: the first puts the merc on RED, the
// merc picks a class, the second spawns them. Bit 1: on RED, bit 2: alive.
int TickRenownDropInTestMerc(int merc)
{
    if (merc <= 0)
    {
        return -1;
    }
    TickRenownExpeditionJoins();
    TF2_SetPlayerClass(merc, TFClass_Soldier);
    TickRenownExpeditionJoins();
    int result = 0;
    if (GetClientTeam(merc) == view_as<int>(TFTeam_Red))
    {
        result |= 1;
    }
    if (IsPlayerAlive(merc))
    {
        result |= 2;
    }
    // Gone at once, not next frame: the spot tests that run next take the
    // 4 RED mercs nearest a spot, and a merc still waiting on a kick would
    // count as one of them.
    if (IsClientInGame(merc))
    {
        ClearRenownSession(merc);
        KickClientEx(merc, "Renown test");
    }
    return result;
}

public void RenownTest_ExpeditionDropIn()
{
    RenownMode savedMode = g_Mode;
    bool savedPrivate = g_RenownPrivate;
    bool savedWave = g_LiveWaveRunning;
    bool savedPublic = g_CvarExpPublic.BoolValue;
    bool savedDropIn = g_CvarExpDropIn.BoolValue;
    bool wasListed = g_ExpPublicSaved;
    // Start from the operator's own hostname, tags and password.
    RestoreRenownExpeditionPublic();
    char savedPassword[128];
    CopyRenownCvar("sv_password", savedPassword, sizeof(savedPassword));

    // A test server: password set, public off, drop-in on, a wave running.
    g_Mode = Mode_Expedition;
    g_RenownPrivate = false;
    g_LiveWaveRunning = true;
    SetRenownCvarString("sv_password", RENOWN_DROPIN_TEST_PASSWORD);
    g_CvarExpPublic.BoolValue = false;
    g_CvarExpDropIn.BoolValue = true;
    ApplyRenownExpeditionPublic();
    char passwordKept[128];
    CopyRenownCvar("sv_password", passwordKept, sizeof(passwordKept));
    bool listedPrivate = IsRenownExpeditionPublic();
    bool dropInOn = IsRenownExpeditionDropIn();
    int passwordJoin = TickRenownDropInTestMerc(CreateRenownDropInTestMerc("A"));

    // Drop-in off: the merc is not moved or spawned.
    g_CvarExpDropIn.BoolValue = false;
    bool dropInOff = IsRenownExpeditionDropIn();
    int offJoin = TickRenownDropInTestMerc(CreateRenownDropInTestMerc("B"));

    // A private server keeps its own rules, drop-in on or not.
    g_CvarExpDropIn.BoolValue = true;
    g_RenownPrivate = true;
    bool dropInPrivate = IsRenownExpeditionDropIn();
    int privateJoin = TickRenownDropInTestMerc(CreateRenownDropInTestMerc("C"));
    g_RenownPrivate = false;

    // Public on: no password while listed, drop-in still on, and the
    // operator's password back once it is off.
    g_CvarExpPublic.BoolValue = true;
    ApplyRenownExpeditionPublic();
    char passwordPublic[128];
    CopyRenownCvar("sv_password", passwordPublic, sizeof(passwordPublic));
    bool listedPublic = IsRenownExpeditionPublic();
    int publicJoin = TickRenownDropInTestMerc(CreateRenownDropInTestMerc("D"));
    RestoreRenownExpeditionPublic();
    char passwordBack[128];
    CopyRenownCvar("sv_password", passwordBack, sizeof(passwordBack));

    // Other modes: no drop-in.
    g_Mode = Mode_Rift;
    bool dropInMission = IsRenownExpeditionDropIn();

    g_Mode = savedMode;
    g_RenownPrivate = savedPrivate;
    g_LiveWaveRunning = savedWave;
    g_CvarExpPublic.BoolValue = savedPublic;
    g_CvarExpDropIn.BoolValue = savedDropIn;
    SetRenownCvarString("sv_password", savedPassword);
    if (wasListed)
    {
        ApplyRenownExpeditionPublic();
    }

    AssertTrue("password, public 0: the password stays", StrEqual(passwordKept, RENOWN_DROPIN_TEST_PASSWORD));
    AssertFalse("password, public 0: not listed", listedPrivate);
    AssertTrue("password, public 0, drop-in 1: drop-in is on", dropInOn);
    AssertEq("password, public 0, drop-in 1: a new merc joins RED and spawns mid-wave", passwordJoin, 3);
    AssertFalse("drop-in 0: drop-in is off", dropInOff);
    AssertEq("drop-in 0: a new merc is not moved to RED or spawned", offJoin, 0);
    AssertFalse("private server: no drop-in", dropInPrivate);
    AssertEq("private server: a new merc is not moved to RED or spawned", privateJoin, 0);
    AssertTrue("public 1: listed", listedPublic);
    AssertTrue("public 1: the password is cleared", passwordPublic[0] == '\0');
    AssertEq("public 1, drop-in 1: a new merc joins RED and spawns", publicJoin, 3);
    AssertTrue("public off again: the operator's password is back", StrEqual(passwordBack, RENOWN_DROPIN_TEST_PASSWORD));
    AssertFalse("a Mission has no drop-in", dropInMission);
}
