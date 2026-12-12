// The last line of the system menu: "Version 2026.12.13 · Build abc1234",
// the build linked to its commit on GitHub. A build from a checkout has no
// commit, so it shows its own id and links nowhere (lib/build-id.ts).

import { BUILD_INFO, type BuildInfo } from "../../lib/build-id";
import { shortBuild } from "../../lib/build-stamp";

export function BuildLine({ info = BUILD_INFO }: { info?: BuildInfo }) {
	const build = shortBuild(info.commit ?? info.build);
	return (
		<p className="sm__build" data-testid="menu-build">
			Version {info.version ?? "dev"} · Build{" "}
			{info.url ? (
				<a href={info.url} rel="noopener noreferrer" target="_blank">
					{build}
				</a>
			) : (
				build
			)}
		</p>
	);
}
