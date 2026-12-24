// Entries that name a mission, for the AOT self-test (renown_aot_selftest.sp).
// Test servers only, never shipped.
//
// AOT picks a map's mission at random, so a fault in one mission shows up on
// some runs only. An entry "map=popfile" runs the map with
// scripts/population/<popfile>.pop (aot_popfile), to play that mission again:
//   ctf_2fort=adv_rodeotron#5

char g_EntryPopfile[96];
bool g_PopfileHooked;
// What the server had, for the entries that name no mission.
char g_ServerPopfile[96];

// Cuts the mission off the entry's map.
void ParseEntryMission(char[] text)
{
    g_EntryPopfile[0] = '\0';
    int equals = FindCharInString(text, '=');
    if (equals != -1)
    {
        strcopy(g_EntryPopfile, sizeof(g_EntryPopfile), text[equals + 1]);
        text[equals] = '\0';
    }
}

// Before the map change: aot.smx reads aot_popfile while the map loads. A run
// whose entries name no mission leaves the setting alone.
void ApplyEntryMission()
{
    ConVar popfile = FindConVar("aot_popfile");
    if (popfile == null || (!g_PopfileHooked && g_EntryPopfile[0] == '\0'))
    {
        return;
    }
    if (!g_PopfileHooked)
    {
        g_PopfileHooked = true;
        popfile.GetString(g_ServerPopfile, sizeof(g_ServerPopfile));
        popfile.AddChangeHook(OnAotPopfileChanged);
    }
    popfile.SetString(g_EntryPopfile[0] != '\0' ? g_EntryPopfile : g_ServerPopfile);
}

// The server's aot.cfg sets aot_popfile on every map start; the entry's
// mission wins while the suite runs.
public void OnAotPopfileChanged(ConVar convar, const char[] oldValue, const char[] newValue)
{
    if (g_Running && g_EntryPopfile[0] != '\0' && !StrEqual(newValue, g_EntryPopfile, false))
    {
        convar.SetString(g_EntryPopfile);
    }
}
