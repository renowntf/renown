// The API restarts for a deploy now and then. For up to a minute it does
// not answer, or the proxy in front of it answers 404 (plain text, not the
// API's own JSON), 500, 502, 503 or 504. A call that meets that tries again by
// itself, waiting longer each time, and logs nothing; only an outage longer
// than the grace is logged, once: "the Renown API was unreachable for N s"
// (#265). A copy of renown/http.inc's grace: this plugin stands alone.

#define STAFF_API_GRACE_SECONDS 60
#define STAFF_API_RETRY_MAX 30.0

enum struct StaffApiOutage
{
    int since;   // Unix time of the first failure in a row, 0 while the API answers
    int last;    // Unix time of the latest failure
    int tries;   // failures in a row
    bool logged; // this outage was logged
}

// The status of an answer, 0 for none, and whether it is the API's own JSON.
int GetStaffStatus(HTTPResponse response, const char[] error, bool &json)
{
    json = false;
    if (error[0] != '\0')
    {
        return 0;
    }
    int status = view_as<int>(response.Status);
    char contentType[96];
    if (status == 404 && (response.GetHeader("Content-Type", contentType, sizeof(contentType)) || response.GetHeader("content-type", contentType, sizeof(contentType))))
    {
        json = StrContains(contentType, "json", false) != -1;
    }
    else
    {
        json = true;
    }
    return status;
}

bool IsStaffApiRestartStatus(int status, bool json)
{
    switch (status)
    {
        case 0, 500, 502, 503, 504:
        {
            return true;
        }
        case 404:
        {
            return !json;
        }
    }
    return false;
}

// A failure that looks like a restart. Answers the seconds the API has been
// out once that is longer than the grace and was not logged yet, else 0.
int NoteStaffApiFailure(StaffApiOutage outage, int now)
{
    if (outage.since == 0 || now < outage.last || now - outage.last > STAFF_API_GRACE_SECONDS)
    {
        outage.since = now;
        outage.tries = 0;
        outage.logged = false;
    }
    outage.last = now;
    outage.tries++;
    int down = now - outage.since;
    if (outage.logged || down < STAFF_API_GRACE_SECONDS)
    {
        return 0;
    }
    outage.logged = true;
    return down;
}

// The API answered: says so when the outage was logged.
void NoteStaffApiBack(StaffApiOutage outage, const char[] call)
{
    if (outage.logged && outage.since > 0)
    {
        LogMessage("the Renown API answers again after %d s (%s)", GetTime() - outage.since, call);
    }
    outage.since = 0;
    outage.last = 0;
    outage.tries = 0;
    outage.logged = false;
}

// Seconds until the next try: 2, 4, 8, 16, then 30.
float GetStaffApiRetryDelay(StaffApiOutage outage)
{
    int tries = outage.tries < 1 ? 1 : (outage.tries > 5 ? 5 : outage.tries);
    float delay = float(1 << tries);
    return delay > STAFF_API_RETRY_MAX ? STAFF_API_RETRY_MAX : delay;
}
