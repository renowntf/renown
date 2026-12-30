#if defined _RENOWN_PLAYLIST_API_PARSE_INCLUDED
    #endinput
#endif
#define _RENOWN_PLAYLIST_API_PARSE_INCLUDED

// Playlists: reading the API's answer.
// Included from playlist.inc.

#if defined _ripext_included_
public void OnRenownPlaylistResponse(HTTPResponse response, any value, const char[] error)
{
    if ((value >> 8) != (g_PlaylistSerial & 0xFFFFF))
    {
        // Sent for an earlier map or playlist.
        return;
    }
    int playlist = (value >> 4) & 0xF;
    int purpose = value & 0xF;
    // An API restart: asked again quietly while it may be a deploy (#265).
    if (!IsRenownHttpSuccess(response) && RetryRenownPlaylistState(response, purpose))
    {
        return;
    }
    RenownPlaylistSnapshot snapshot;
    bool ok = ReadRenownPlaylistResponse(response, error, playlist, snapshot);
    if (ok)
    {
        NoteRenownApiAnswer(g_PlaylistOutage, GetTime());
    }
    if (ok && g_PlaylistFailureLogged)
    {
        g_PlaylistFailureLogged = false;
        LogMessage("Renown playlist %s is reachable again", g_RenownPlaylistIds[playlist]);
    }
    if (purpose == PlaylistFetch_Rotation)
    {
        if (ok && snapshot.switchPlaylist[0] != '\0' && CountRenownPlaylistHumans() == 0)
        {
            g_PlaylistRotationStage = Rotation_Idle;
            SwitchRenownServerType(snapshot.switchPlaylist);
            return;
        }
        if (ok)
        {
            g_PlaylistFresh = snapshot;
            g_PlaylistFreshValid = true;
        }
        FinishRenownPlaylistRotation();
        return;
    }
    if (!ok)
    {
        return;
    }
    if (snapshot.switchPlaylist[0] != '\0' && CountRenownPlaylistHumans() == 0)
    {
        // The queue took this empty server over for another playlist.
        SwitchRenownServerType(snapshot.switchPlaylist);
        return;
    }
    if (purpose == PlaylistFetch_Refresh)
    {
        HandleRenownPlaylistRefresh(snapshot);
        return;
    }
    if (IsRenownPlaylistAnswerLate(CountRenownPlaylistHumans(), IsRenownMvmWaveRunning()))
    {
        // The API was away while the map started, and the squad plays by now.
        // Asked again once nobody is here (Timer_RenownPlaylistTick).
        LogMessage("Renown playlist %s answered late, the run in play goes on without it", g_RenownPlaylistIds[playlist]);
        return;
    }
    ApplyRenownPlaylistMapStart(snapshot);
}

bool ReadRenownPlaylistResponse(HTTPResponse response, const char[] error, int playlist, RenownPlaylistSnapshot snapshot)
{
    HTTPStatus status = response.Status;
    if (IsRenownApiRestarting(response))
    {
        // Not the playlist's fault: the API was away longer than a deploy.
        LogRenownPlaylistFailure("the Renown API was unreachable for %d s (HTTP %d, %s)", GetRenownApiOutageSeconds(g_PlaylistOutage, GetTime()), view_as<int>(status), error[0] != '\0' ? error : "no error text");
        return false;
    }
    if (status == HTTPStatus_Invalid)
    {
        LogRenownPlaylistFailure("request failed: %s", error[0] != '\0' ? error : "no response");
        return false;
    }
    if (status == HTTPStatus_NotFound)
    {
        LogRenownPlaylistFailure("the API does not know playlist \"%s\" (HTTP 404)", g_RenownPlaylistIds[playlist]);
        return false;
    }
    if (status != HTTPStatus_OK)
    {
        LogRenownPlaylistFailure("the API answered HTTP %d", view_as<int>(status));
        return false;
    }
    char contentType[96];
    if (!IsRenownJsonContent(response, contentType, sizeof(contentType)))
    {
        LogRenownPlaylistFailure("the API answered with %s instead of JSON", contentType);
        return false;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    if (root == null)
    {
        LogRenownPlaylistFailure("the API answered with an empty body");
        return false;
    }
    char reason[128];
    if (!ParseRenownPlaylistJson(root, playlist, snapshot, reason, sizeof(reason)))
    {
        LogRenownPlaylistFailure("the API answer is not usable (%s)", reason);
        return false;
    }
    return true;
}

bool ParseRenownPlaylistMode(const char[] mode, bool &expedition)
{
    if (StrEqual(mode, "expedition", false))
    {
        expedition = true;
        return true;
    }
    if (StrEqual(mode, "rift", false))
    {
        expedition = false;
        return true;
    }
    return false;
}

int ClampRenownStartWave(int wave)
{
    if (wave < 1)
    {
        return 1;
    }
    return wave > RENOWN_MAX_WAVE_RECORDS ? RENOWN_MAX_WAVE_RECORDS : wave;
}

bool ParseRenownPlaylistJson(JSONObject root, int playlist, RenownPlaylistSnapshot snapshot, char[] reason, int reasonLength)
{
    snapshot.playlist = playlist;
    char text[256];
    if (ReadRenownJsonString(root, "playlistId", text, sizeof(text)) && !StrEqual(text, g_RenownPlaylistIds[playlist], false))
    {
        FormatEx(reason, reasonLength, "it is for playlist %s", text);
        return false;
    }
    if (!root.HasKey("inWindow") || !ReadRenownJsonString(root, "mode", text, sizeof(text)))
    {
        strcopy(reason, reasonLength, "inWindow or mode is missing");
        return false;
    }
    snapshot.inWindow = root.GetBool("inWindow");
    if (!ParseRenownPlaylistMode(text, snapshot.expedition))
    {
        FormatEx(reason, reasonLength, "unknown mode %s", text);
        return false;
    }
    if (ReadRenownJsonString(root, "popfile", snapshot.popfile, sizeof(snapshot.popfile)))
    {
        LowercaseRenownString(snapshot.popfile);
        if (!IsRenownSafePopfileName(snapshot.popfile))
        {
            strcopy(reason, reasonLength, "the popfile name has unsafe characters");
            return false;
        }
    }
    ReadRenownAotSide(root, snapshot.aotSide, sizeof(snapshot.aotSide));
    ReadRenownJsonString(root, "title", snapshot.title, sizeof(snapshot.title));
    snapshot.startWave = ClampRenownStartWave(ReadRenownJsonInt(root, "startWave", 1));

    snapshot.modifierBits = 0;
    if (ReadRenownJsonString(root, "modifierCsv", text, sizeof(text)))
    {
        snapshot.modifierBits = ParseRenownModifierCsv(text);
    }
    else if (HasRenownJsonValue(root, "modifiers"))
    {
        JSONArray modifiers = view_as<JSONArray>(root.Get("modifiers"));
        if (modifiers != null)
        {
            for (int index = 0; index < modifiers.Length && index < RENOWN_MAX_MODIFIER_PARTS; index++)
            {
                if (modifiers.GetString(index, text, sizeof(text)))
                {
                    snapshot.modifierBits |= ParseRenownModifierCsv(text);
                }
            }
            delete modifiers;
        }
    }

    snapshot.askedModifierBits = snapshot.modifierBits;

    // xpMultiplier already includes double_xp.
    snapshot.xpMultiplier = ReadRenownJsonFloat(root, "xpMultiplier", 1.0);
    if (!(snapshot.xpMultiplier > 0.0) || snapshot.xpMultiplier > 10.0)
    {
        LogError("Renown playlist %s sent xpMultiplier %.2f; using 1", g_RenownPlaylistIds[playlist], snapshot.xpMultiplier);
        snapshot.xpMultiplier = 1.0;
    }
    // Raid and Escort: the timed objective. An older API without it means none.
    snapshot.objective = view_as<int>(RenownObjective_None);
    if (ReadRenownJsonString(root, "objective", text, sizeof(text)))
    {
        snapshot.objective = view_as<int>(ParseRenownObjectiveId(text));
    }

    int endsIn = ReadRenownJsonInt(root, "windowEndsInSeconds", -1);
    if (endsIn > 31 * 86400)
    {
        endsIn = 31 * 86400;
    }
    snapshot.windowEndsAt = endsIn >= 0 ? GetTime() + endsIn : 0;

    snapshot.nextMap[0] = '\0';
    snapshot.nextWorkshopId[0] = '\0';
    snapshot.nextPopfile[0] = '\0';
    snapshot.nextAotSide[0] = '\0';
    snapshot.nextTitle[0] = '\0';
    snapshot.nextExpedition = false;
    snapshot.nextStartWave = 1;
    if (ReadRenownJsonString(root, "switchPlaylist", snapshot.switchPlaylist, sizeof(snapshot.switchPlaylist)))
    {
        LowercaseRenownString(snapshot.switchPlaylist);
        // A playlist, or aot for Attack on Teufort with the pool on (server_pool.inc).
        if (FindRenownPlaylist(snapshot.switchPlaylist) == -1 && !(IsRenownPoolOn() && StrEqual(snapshot.switchPlaylist, RENOWN_AOT_TYPE)))
        {
            snapshot.switchPlaylist[0] = '\0';
        }
    }
    JSONObject next = GetRenownJsonObject(root, "next");
    if (next != null)
    {
        if (ReadRenownJsonString(next, "mapId", snapshot.nextMap, sizeof(snapshot.nextMap)) && !IsRenownSafeMapName(snapshot.nextMap))
        {
            snapshot.nextMap[0] = '\0';
        }
        if (ReadRenownJsonString(next, "workshopId", snapshot.nextWorkshopId, sizeof(snapshot.nextWorkshopId)) && !IsRenownWorkshopId(snapshot.nextWorkshopId))
        {
            // An id that is not a plain number never reaches the console,
            // and the map it belongs to is not loaded under another name.
            snapshot.nextWorkshopId[0] = '\0';
            snapshot.nextMap[0] = '\0';
        }
        if (ReadRenownJsonString(next, "popfile", snapshot.nextPopfile, sizeof(snapshot.nextPopfile)))
        {
            LowercaseRenownString(snapshot.nextPopfile);
            if (!IsRenownSafePopfileName(snapshot.nextPopfile))
            {
                snapshot.nextPopfile[0] = '\0';
            }
        }
        ReadRenownAotSide(next, snapshot.nextAotSide, sizeof(snapshot.nextAotSide));
        if (!ReadRenownJsonString(next, "title", snapshot.nextTitle, sizeof(snapshot.nextTitle)))
        {
            strcopy(snapshot.nextTitle, sizeof(snapshot.nextTitle), snapshot.nextMap);
        }
        if (ReadRenownJsonString(next, "mode", text, sizeof(text)))
        {
            ParseRenownPlaylistMode(text, snapshot.nextExpedition);
        }
        snapshot.nextStartWave = ClampRenownStartWave(ReadRenownJsonInt(next, "startWave", 1));
        delete next;
    }
    return true;
}
#endif

int ParseRenownModifierCsv(const char[] csv)
{
    char parts[RENOWN_MAX_MODIFIER_PARTS][32];
    int count = ExplodeString(csv, ",", parts, sizeof(parts), sizeof(parts[]));
    int bits = 0;
    for (int index = 0; index < count; index++)
    {
        TrimString(parts[index]);
        if (parts[index][0] == '\0')
        {
            continue;
        }
        int bots = FindRenownBotsLevel(parts[index]);
        if (bots > 0)
        {
            bits = WithRenownBotsLevel(bits, bots);
            continue;
        }
        int modifier = FindRenownModifier(parts[index]);
        if (modifier == -1)
        {
            LogMessage("Renown ignores unknown playlist modifier \"%s\"", parts[index]);
            continue;
        }
        bits |= 1 << modifier;
    }
    return bits;
}

// Copies the parts of an answer that can change while a map is running:
// whether the map is still in its window, when the window ends and what comes
// next. Mode, popfile, modifiers and XP stay as they were at map start, until
// nobody is on (HandleRenownPlaylistRefresh).
void CopyRenownPlaylistSchedule(RenownPlaylistSnapshot target, RenownPlaylistSnapshot source)
{
    target.inWindow = source.inWindow;
    target.windowEndsAt = source.windowEndsAt;
    strcopy(target.nextMap, sizeof(target.nextMap), source.nextMap);
    strcopy(target.nextWorkshopId, sizeof(target.nextWorkshopId), source.nextWorkshopId);
    strcopy(target.nextPopfile, sizeof(target.nextPopfile), source.nextPopfile);
    strcopy(target.nextAotSide, sizeof(target.nextAotSide), source.nextAotSide);
    strcopy(target.nextTitle, sizeof(target.nextTitle), source.nextTitle);
    target.nextExpedition = source.nextExpedition;
    target.nextStartWave = source.nextStartWave;
}
