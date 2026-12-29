#if defined _RENOWN_TRACE_LOGS_INCLUDED
    #endinput
#endif
#define _RENOWN_TRACE_LOGS_INCLUDED

// The new lines of SourceMod's logs for trace.inc: all of the error log
// (errors_<day>.log), and the crash and exception lines of the main log
// (L<day>.log), where Accelerator writes its crash ids. Each line keeps the
// map it was read on: a line that waits for the next batch can go out on the
// next map. Included from trace.inc, with HTTP only.

// Today's file of a stream: SourceMod names its logs by the local day.
void GetRenownTraceLogName(int stream, char[] name, int size)
{
    char day[16];
    FormatTime(day, sizeof(day), "%Y%m%d", GetTime());
    FormatEx(name, size, stream == 0 ? "errors_%s.log" : "L%s.log", day);
}

void GetRenownTraceStatePath(char[] path, int size)
{
    BuildPath(Path_SM, path, size, "data/renown_trace.txt");
}

// Where each log was left. On the first run ever, the logs so far are old
// news: reading starts at their end.
void LoadRenownTraceLogs()
{
    char path[PLATFORM_MAX_PATH], key[16];
    GetRenownTraceStatePath(path, sizeof(path));
    KeyValues state = new KeyValues("renown_trace");
    bool known = state.ImportFromFile(path);
    for (int stream = 0; stream < RENOWN_TRACE_STREAMS; stream++)
    {
        FormatEx(key, sizeof(key), "log%d", stream);
        state.GetString(key, g_RenownTraceLog[stream], sizeof(g_RenownTraceLog[]), "");
        FormatEx(key, sizeof(key), "at%d", stream);
        g_RenownTraceLogAt[stream] = state.GetNum(key, 0);
        if (!known || g_RenownTraceLog[stream][0] == '\0')
        {
            GetRenownTraceLogName(stream, g_RenownTraceLog[stream], sizeof(g_RenownTraceLog[]));
            g_RenownTraceLogAt[stream] = known ? 0 : GetRenownTraceLogSize(g_RenownTraceLog[stream]);
            g_RenownTraceLogMoved = true;
        }
    }
    delete state;
    SaveRenownTraceLogs();
}

void SaveRenownTraceLogs()
{
    if (!g_RenownTraceLogMoved)
    {
        return;
    }
    char path[PLATFORM_MAX_PATH], key[16];
    GetRenownTraceStatePath(path, sizeof(path));
    KeyValues state = new KeyValues("renown_trace");
    for (int stream = 0; stream < RENOWN_TRACE_STREAMS; stream++)
    {
        FormatEx(key, sizeof(key), "log%d", stream);
        state.SetString(key, g_RenownTraceLog[stream]);
        FormatEx(key, sizeof(key), "at%d", stream);
        state.SetNum(key, g_RenownTraceLogAt[stream]);
    }
    state.ExportToFile(path);
    delete state;
    g_RenownTraceLogMoved = false;
}

int GetRenownTraceLogSize(const char[] name)
{
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), "logs/%s", name);
    return FileExists(path) ? FileSize(path) : 0;
}

void ReadRenownTraceLogs()
{
    if (!g_CvarRenownTrace.BoolValue)
    {
        return;
    }
    if (g_RenownTraceLines == null)
    {
        g_RenownTraceLines = new JSONArray();
    }
    char today[32];
    for (int stream = 0; stream < RENOWN_TRACE_STREAMS; stream++)
    {
        GetRenownTraceLogName(stream, today, sizeof(today));
        // A new day: yesterday's file is read to its end first.
        if (ReadRenownTraceLog(stream) && !StrEqual(g_RenownTraceLog[stream], today))
        {
            strcopy(g_RenownTraceLog[stream], sizeof(g_RenownTraceLog[]), today);
            g_RenownTraceLogAt[stream] = 0;
            g_RenownTraceLogMoved = true;
            ReadRenownTraceLog(stream);
        }
    }
    SaveRenownTraceLogs();
}

// The main log is long; only its crash and exception lines are sent.
bool IsRenownTraceLogLine(int stream, const char[] line)
{
    return stream == 0 || StrContains(line, "Accelerator", false) != -1 || StrContains(line, "Crash ID", false) != -1
        || StrContains(line, "[SM] Exception", false) != -1 || StrContains(line, "crash dump", false) != -1;
}

// One log line as the batch sends it, with the map it was read on. Null for
// text cut inside a character, which is not valid JSON text.
JSONObject NewRenownTraceLine(const char[] file, const char[] text)
{
    JSONObject entry = new JSONObject();
    entry.SetString("file", file);
    if (!entry.SetString("text", text))
    {
        delete entry;
        return null;
    }
    char map[64];
    if (GetRenownTraceMap(map, sizeof(map)))
    {
        entry.SetString("map", map);
    }
    return entry;
}

// Queues the new whole lines of one log. True once it is read to the end.
bool ReadRenownTraceLog(int stream)
{
    char path[PLATFORM_MAX_PATH];
    BuildPath(Path_SM, path, sizeof(path), "logs/%s", g_RenownTraceLog[stream]);
    if (!FileExists(path))
    {
        return true;
    }
    int size = FileSize(path);
    if (size < g_RenownTraceLogAt[stream])
    {
        g_RenownTraceLogAt[stream] = 0;
    }
    if (size == g_RenownTraceLogAt[stream])
    {
        return true;
    }
    File file = OpenFile(path, "r");
    if (file == null || !file.Seek(g_RenownTraceLogAt[stream], SEEK_SET))
    {
        delete file;
        return true;
    }
    char line[800];
    bool finished = false;
    for (int scanned = 0; scanned < RENOWN_TRACE_SCAN_LINES && g_RenownTraceLines.Length < RENOWN_TRACE_MAX_LINES; scanned++)
    {
        int start = file.Position;
        if (!file.ReadLine(line, sizeof(line)))
        {
            finished = true;
            break;
        }
        int length = strlen(line);
        // A line still being written waits for its end; one too long for the
        // buffer goes in pieces.
        if (length > 0 && line[length - 1] != '\n' && length < sizeof(line) - 1)
        {
            file.Seek(start, SEEK_SET);
            finished = true;
            break;
        }
        TrimString(line);
        if (line[0] != '\0' && IsRenownTraceLogLine(stream, line))
        {
            JSONObject entry = NewRenownTraceLine(g_RenownTraceLog[stream], line);
            if (entry != null)
            {
                g_RenownTraceLines.Push(entry);
                delete entry;
            }
        }
    }
    int position = file.Position;
    delete file;
    if (position != g_RenownTraceLogAt[stream])
    {
        g_RenownTraceLogAt[stream] = position;
        g_RenownTraceLogMoved = true;
    }
    return finished;
}
