#if defined _RENOWN_ONE_PER_TICK_INCLUDED
    #endinput
#endif
#define _RENOWN_ONE_PER_TICK_INCLUDED

// Work that comes for every merc at the same moment and is done for one merc
// a tick, so 32 mercs do not make one long tick (#1182): the periodic sync
// (sync.inc) and the random start spot (merc_spawns.inc). Frames, not timers:
// SourceMod looks at its timers only ten times a second, so those that are due
// within 0.1 s all run in one tick. Mercs wait by user ID; who left is skipped.

ArrayList g_TickMercSyncs;
ArrayList g_TickMercSpawns;
bool g_TickWorkFrame;

// Map start: nobody waits for anything of the last map.
void ResetRenownTickWork()
{
    delete g_TickMercSyncs;
    delete g_TickMercSpawns;
}

void QueueRenownMercSync(int userId)
{
    QueueRenownTickWork(g_TickMercSyncs, userId);
}

void QueueRenownMercSpawn(int userId)
{
    QueueRenownTickWork(g_TickMercSpawns, userId);
}

void QueueRenownTickWork(ArrayList &line, int userId)
{
    if (line == null)
    {
        line = new ArrayList();
    }
    // Once is enough for a merc who still waits.
    if (line.FindValue(userId) == -1)
    {
        line.Push(userId);
    }
    if (!g_TickWorkFrame)
    {
        g_TickWorkFrame = true;
        RequestFrame(Frame_RenownTickWork);
    }
}

// The first who waits and is still in the server, taken off the line; 0 for none.
int TakeRenownTickWork(ArrayList line)
{
    while (line != null && line.Length > 0)
    {
        int client = GetClientOfUserId(line.Get(0));
        line.Erase(0);
        if (client > 0)
        {
            return client;
        }
    }
    return 0;
}

public void Frame_RenownTickWork(any data)
{
    g_TickWorkFrame = false;
    int client = TakeRenownTickWork(g_TickMercSpawns);
    if (client > 0)
    {
        StartRenownMercAtRandomSpot(client);
    }
    client = TakeRenownTickWork(g_TickMercSyncs);
    if (client > 0)
    {
        SyncRenownMercOnTime(client);
    }
    bool more = (g_TickMercSpawns != null && g_TickMercSpawns.Length > 0) || (g_TickMercSyncs != null && g_TickMercSyncs.Length > 0);
    if (more && !g_TickWorkFrame)
    {
        g_TickWorkFrame = true;
        RequestFrame(Frame_RenownTickWork);
    }
}
