#if defined _RENOWN_SPEED_NUMBERS_INCLUDED
    #endinput
#endif
#define _RENOWN_SPEED_NUMBERS_INCLUDED

// The speed measurement's numbers: the work of each tick, the user messages and
// SourceTV's bytes. Included from renown_speed.sp.

// ---- The work of a tick -----------------------------------------------------

// The processor time of the server's main thread in nanoseconds, its last nine
// digits: a tick's work is far under a second. The kernel counts it up to the
// thread's last sleep, so read at the start of a tick it holds all work until
// the tick before ended. -1 when it cannot be read. OpenFile starts in tf/; the
// steps up that are too many stay at the top folder.
int ReadCpu()
{
    File file = OpenFile("../../../../../../../../../../../../../../../../proc/self/schedstat", "r");
    if (file == null)
    {
        return -1;
    }
    char line[96];
    bool read = file.ReadLine(line, sizeof(line));
    delete file;
    int end = read ? FindCharInString(line, ' ') : -1;
    if (end < 1)
    {
        return -1;
    }
    line[end] = '\0';
    return StringToInt(line[end > 9 ? end - 9 : 0]);
}

// What the reading itself adds to every timed tick.
void NoteReadCost()
{
    g_Clock.Start();
    for (int turn = 0; turn < 100; turn++)
    {
        ReadCpu();
    }
    g_Clock.Stop();
    Note("one reading of the processor time takes %.3f ms, and every timed tick has one", g_Clock.Time * 10.0);
}

public void OnGameFrame()
{
    if (g_Step == Step_Off || g_Step == Step_Done)
    {
        return;
    }
    if (g_Timing)
    {
        TimeTick();
    }
    SendMercCommands();
    TickFight();
}

public void OnPlayerSpawn(Event event, const char[] name, bool dontBroadcast)
{
    int client = GetClientOfUserId(event.GetInt("userid"));
    if (client > 0 && !g_Merc[client] && GetClientTeam(client) == view_as<int>(TFTeam_Blue))
    {
        g_RobotCame = true;
    }
}

void TimeTick()
{
    int cpu = ReadCpu();
    g_Clock.Stop();
    float gap = g_Clock.Time * 1000.0;
    g_Clock.Start();
    if (g_CpuBefore >= 0 && cpu >= 0 && g_Ticks < MAX_TICKS)
    {
        int work = cpu - g_CpuBefore;
        work = work < 0 ? work + 1000000000 : work;
        g_Work[g_Ticks++] = work;
        if (!g_RobotCame)
        {
            g_CalmWork[g_CalmTicks++] = work;
        }
        g_LateTicks += gap > LATE_MS ? 1 : 0;
        g_WorstGap = gap > g_WorstGap ? gap : g_WorstGap;
        if (g_Ticks % 66 == 0)
        {
            g_RobotSum += float(CountRobots(false));
            g_RobotSamples++;
        }
    }
    g_CpuBefore = cpu;
    g_RobotCame = false;
}

void StartTiming()
{
    g_Ticks = 0;
    g_CalmTicks = 0;
    g_LateTicks = 0;
    g_WorstGap = 0.0;
    g_CpuBefore = -1;
    g_RobotSum = 0.0;
    g_RobotSamples = 0;
    g_TvBytes = ReadTvBytes();
    g_Clock.Start();
    g_Timing = true;
}

float GetWorkMs(const int[] work, int ticks, float part)
{
    int index = RoundToFloor(float(ticks) * part);
    return float(work[index < ticks ? index : ticks - 1]) / 1000000.0;
}

// "ticks=... over15ms=..." of these ticks, which it sorts.
void DescribeWork(int[] work, int ticks, char[] text, int maxlen)
{
    SortIntegers(work, ticks);
    float sum;
    int over;
    for (int tick = 0; tick < ticks; tick++)
    {
        float ms = float(work[tick]) / 1000000.0;
        sum += ms;
        over += ms > TICK_MS ? 1 : 0;
    }
    FormatEx(text, maxlen, "ticks=%d work_ms mean=%.2f median=%.2f p95=%.2f p99=%.2f worst=%.2f over15ms=%d", ticks, sum / float(ticks),
        GetWorkMs(work, ticks, 0.5), GetWorkMs(work, ticks, 0.95), GetWorkMs(work, ticks, 0.99), GetWorkMs(work, ticks, 1.0), over);
}

void ReportTiming()
{
    g_Timing = false;
    if (g_Ticks == 0 || g_CalmTicks == 0)
    {
        Check("ticks were timed", false);
        return;
    }
    char text[192];
    DescribeWork(g_Work, g_Ticks, text, sizeof(text));
    PrintToServer("%s RESULT mercs=%d robots=%.1f %s late=%d worst_gap_ms=%.1f", TAG, CountMercs(),
        g_RobotSamples > 0 ? g_RobotSum / float(g_RobotSamples) : 0.0, text, g_LateTicks, g_WorstGap);
    DescribeWork(g_CalmWork, g_CalmTicks, text, sizeof(text));
    PrintToServer("%s CALM mercs=%d %s", TAG, CountMercs(), text);
}

// ---- What is sent -----------------------------------------------------------

// SourceTV's recordings of this server so far (renown/demos.inc).
int ReadTvBytes()
{
    DirectoryListing folder = OpenDirectory("demos");
    if (folder == null)
    {
        return 0;
    }
    int bytes;
    char name[PLATFORM_MAX_PATH], path[PLATFORM_MAX_PATH];
    FileType type;
    while (folder.GetNext(name, sizeof(name), type))
    {
        if (type == FileType_File)
        {
            FormatEx(path, sizeof(path), "demos/%s", name);
            bytes += FileSize(path);
        }
    }
    delete folder;
    return bytes;
}

void StartMessages()
{
    g_MessageHooks = 0;
    char name[64];
    for (int id = 0; id < MAX_MESSAGES; id++)
    {
        UserMsg message = view_as<UserMsg>(id);
        if (!GetUserMessageName(message, name, sizeof(name)))
        {
            break;
        }
        g_Messages[g_MessageHooks++] = message;
        g_MessageCount[id] = 0;
        g_MessageBytes[id] = 0;
        HookUserMessage(message, OnMessage);
    }
}

void UnhookMessages()
{
    for (int index = 0; index < g_MessageHooks; index++)
    {
        UnhookUserMessage(g_Messages[index], OnMessage);
    }
    g_MessageHooks = 0;
}

public Action OnMessage(UserMsg message, BfRead msg, const int[] players, int playersNum, bool reliable, bool init)
{
    int id = view_as<int>(message);
    int bytes = msg.BytesLeft;
    for (int index = 0; index < playersNum; index++)
    {
        if (g_Merc[players[index]])
        {
            g_MessageCount[id]++;
            g_MessageBytes[id] += bytes;
        }
    }
    return Plugin_Continue;
}

void ReportMessages()
{
    int hooks = g_MessageHooks;
    UnhookMessages();
    int mercs = CountMercs();
    int count, bytes;
    for (int id = 0; id < hooks; id++)
    {
        count += g_MessageCount[id];
        bytes += g_MessageBytes[id];
    }
    float each = float((mercs > 0 ? mercs : 1) * MESSAGE_SECONDS);
    PrintToServer("%s NET mercs=%d messages_per_merc_s=%.1f bytes_per_merc_s=%.0f bytes_all_s=%.0f sourcetv_bytes_s=%.0f",
        TAG, mercs, float(count) / each, float(bytes) / each, float(bytes) / float(MESSAGE_SECONDS),
        float(ReadTvBytes() - g_TvBytes) / float(TIMING_SECONDS + MESSAGE_SECONDS));
    // The kinds that take the most, the largest first.
    for (int line = 0; line < 12; line++)
    {
        int most = -1;
        for (int id = 0; id < hooks; id++)
        {
            if (g_MessageCount[id] > 0 && (most == -1 || g_MessageBytes[id] > g_MessageBytes[most]))
            {
                most = id;
            }
        }
        if (most == -1)
        {
            break;
        }
        char name[64];
        GetUserMessageName(view_as<UserMsg>(most), name, sizeof(name));
        PrintToServer("%s NET mercs=%d %s messages_per_merc_s=%.2f bytes_per_merc_s=%.0f", TAG, mercs, name,
            float(g_MessageCount[most]) / each, float(g_MessageBytes[most]) / each);
        g_MessageCount[most] = 0;
    }
}
