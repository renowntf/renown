// The staff list of server builds (admin-server-builds.tsx): one row per
// game server with its address, builds, map, players and last heartbeat.

import {
	AOT_COMMIT_URL,
	RENOWN_COMMIT_URL,
	type ServerBuildMatch,
	type ServerBuildRow,
	type ServerBuildsView,
} from "@renown/game-data";

const MATCH_LABEL: Record<ServerBuildMatch, string> = {
	behind: "Behind master",
	master: "Matches master",
	"off-master": "Not on master",
	"same-game": "Same game code",
	unknown: "Not checked",
};

function when(iso: string): string {
	return new Date(iso).toLocaleString(undefined, {
		day: "numeric",
		hour: "2-digit",
		minute: "2-digit",
		month: "short",
	});
}

export function CommitLink({
	base,
	commit,
	version,
}: {
	base: string;
	commit: string;
	version: string | null;
}) {
	return (
		<a href={`${base}${commit}`} rel="noopener noreferrer" target="_blank">
			{version ? `${version} · ` : ""}
			{commit.slice(0, 7)}
		</a>
	);
}

function PluginBuild({ server }: { server: ServerBuildRow }) {
	if (!server.buildCommit) {
		return (
			<>
				Not reported since {when(server.buildMissingSince ?? server.lastSeenAt)}
			</>
		);
	}
	return (
		<CommitLink
			base={RENOWN_COMMIT_URL}
			commit={server.buildCommit}
			version={server.buildVersion}
		/>
	);
}

/** AOT's release as it is published: "v1.1.2". */
function aotRelease(version: string): string {
	return `v${version.replace(/^v/, "")}`;
}

function AotBuild({ server }: { server: ServerBuildRow }) {
	if (server.aotCommit) {
		return (
			<CommitLink
				base={AOT_COMMIT_URL}
				commit={server.aotCommit}
				version={server.aotVersion ? aotRelease(server.aotVersion) : null}
			/>
		);
	}
	return (
		<>{server.aotVersion ? aotRelease(server.aotVersion) : "Not reported"}</>
	);
}

/** The list itself, from the API's answer. */
export function ServerBuildList({ view }: { view: ServerBuildsView }) {
	if (view.servers.length === 0) {
		return (
			<p className="admin-section__note">
				No game server on the allow-list has sent a heartbeat yet.
			</p>
		);
	}
	return (
		<ul className="rn-rows admin-builds">
			{view.servers.map((server) => (
				<li className="rn-row" key={server.serverId}>
					<div className="admin-builds__name">
						<strong>{server.label}</strong>
						{server.match ? (
							<span className="rn-tag" data-match={server.match}>
								{MATCH_LABEL[server.match]}
							</span>
						) : null}
					</div>
					<dl>
						<div>
							<dt>Address</dt>
							<dd>{server.connectAddress ?? server.serverId}</dd>
						</div>
						<div>
							<dt>Plugin build</dt>
							<dd>
								<PluginBuild server={server} />
							</dd>
						</div>
						<div>
							<dt>AOT</dt>
							<dd>
								<AotBuild server={server} />
							</dd>
						</div>
						<div>
							<dt>Runs</dt>
							<dd>{server.runs}</dd>
						</div>
						<div>
							<dt>Map</dt>
							<dd>{server.map || "None"}</dd>
						</div>
						<div>
							<dt>Players</dt>
							<dd>
								{server.players}/{server.maxPlayers}
							</dd>
						</div>
						<div>
							<dt>Last seen</dt>
							<dd>
								<time dateTime={server.lastSeenAt}>
									{when(server.lastSeenAt)}
								</time>
							</dd>
						</div>
					</dl>
				</li>
			))}
		</ul>
	);
}
