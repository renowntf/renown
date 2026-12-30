#if defined _RENOWN_SERVER_CONFIG_INCLUDED
    #endinput
#endif
#define _RENOWN_SERVER_CONFIG_INCLUDED

// The server config the API holds: contracts, the season's number and name,
// birthday party mode and the season's theme. Asked for at map start and on every
// periodic sync.

void RequestServerContractConfig()
{
#if defined _ripext_included_
    char url[256], token[256], serverId[64];
    if (!GetRenownServerEndpoint("/server-config", url, sizeof(url), token, sizeof(token), serverId, sizeof(serverId)))
    {
        return;
    }
    HTTPRequest request = NewRenownServerRequest(url, token, false);
    request.AppendQueryParam("serverId", "%s", serverId);
    request.Get(OnRenownContractConfigResponse, 0);
#endif
}

#if defined _ripext_included_
public void OnRenownContractConfigResponse(HTTPResponse response, any value)
{
    if (response.Status != HTTPStatus_OK)
    {
        return;
    }
    JSONObject root = view_as<JSONObject>(response.Data);
    ApplyRenownBirthdayConfig(root);
    // The season's theme: "winter" dresses the robots (smissmas.inc).
    ApplyRenownSmissmasConfig(root);
    // The admin's Expedition sizes (exp_config.inc).
    ApplyRenownExpeditionTunables(root);
    // And the XP for kills, assists and time (play_xp.inc).
    ApplyRenownPlayXpTunables(root);
    if (!root.HasKey("contracts"))
    {
        return;
    }
    JSON contractData = root.Get("contracts");
    ApplyServerContracts(contractData);
    delete contractData;
    // After the contracts, so season contracts start over against the new list.
    if (root.HasKey("season"))
    {
        JSONObject season = view_as<JSONObject>(root.Get("season"));
        // The name first: a new number tells the mercs its name (database.inc).
        char label[64];
        if (season.HasKey("label") && season.GetString("label", label, sizeof(label)))
        {
            ApplyRenownSeasonLabel(label);
        }
        if (season.HasKey("number"))
        {
            ApplyRenownSeasonNumber(season.GetInt("number"));
        }
        delete season;
    }
}
#endif
