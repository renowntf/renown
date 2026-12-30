# TF2 files

Renown's site uses Team Fortress 2's own models, sounds, music, fonts and art,
and its game servers use community MvM popfiles and nav meshes. None of these
are ours to license under the AGPL (Valve's files, and popfiles by the map
authors), so they are not in this repo. `manifest.txt` lists each
one by path and SHA-256; the bytes live in a store outside git, one file per
hash under `<store>/objects/`.

| File | What it does |
| --- | --- |
| `rules.txt` | Which paths are TF2 files (one regex per line). The `.gitignore` block and the guard test (`apps/web/src/lib/tf-assets-guard.test.ts`) follow it. |
| `manifest.txt` | Every TF2 file the site needs: `<sha256>  <path>`. |
| `fetch.sh [store] [prefix]` | Puts the files in place in this checkout. Store: the argument, else `$RENOWN_TF_ASSETS`, else `/srv/renown-tf-assets`. A prefix such as `game/` fetches only the files under it. |
| `pack.sh <store>` | Reads paths on stdin, writes `manifest.txt` and copies the bytes into the store. |
| `sync.sh <store> <ssh-target> [remote-store] [prefix]` | Sends a build machine the objects it lacks. |

The deploy build and the Azure test gate run `fetch.sh` after unpacking the
commit, so renown.tf ships the same files it always has. The game deploy
(`tools/deploy-game.ps1`) and the TF2 server tests run `fetch.sh <store> game/`
for the popfiles under `game/tf/scripts/population` and the nav meshes under
`game/tf/maps`.

The Civilian model for the escort bots (`game/tf/models/player/civilian` and
`game/tf/materials/models/player/civilian_vip`, 21 files) comes from titan's
public content pack (titantf/Titan-DLC). It is not in git either: `fetch.sh`
puts it in place and `tools/package-sourcemod.ps1` copies it into the server
package. Players download it from the FastDL host set in `sv_downloadurl`.

One TF2-format file stays in git on purpose: the trail material
`game/tf/materials/trails/beam_01.vmt` and `.vtf` come with
`third_party/trails-chroma` under its GPL-3.0 licence, so the `.vtf`/`.vmt`
rule covers `apps/` only.

To add or change a TF2 file, put it in place, then:

```sh
{ cut -c67- tools/tf-assets/manifest.txt; echo path/to/new-file.webp; } |
  sh tools/tf-assets/pack.sh "$RENOWN_TF_ASSETS"
```

Commit `manifest.txt` and run `sync.sh` for each build machine before the
commit ships.

For new wave bar pictures in the popfiles, `bun tools/workshop-import.ts icons
--store <store>` does all of this but the `sync.sh` step
(`docs/internal/workshop-maps.mdx`).

Without a store the site still runs, but models, sounds, TF2 fonts and map art
are missing, and the tests that read them fail. The files come from a TF2
install: `tools/tf-loadout`, `tools/map3d`, `tools/mapshots`,
`tools/tf-badges`, `tools/pool-photos.ts` and the `tools/*-icons.py` scripts
export them from the game's files.

The live map pictures of a map (`apps/web/public/assets/maps/radar` and
`overview`) are drawn by `.github/workflows/map-pictures.yml`, which gets the
map itself from the Workshop or from TF2's own server files. Its artifact is
encrypted, as anyone can download one: the top of that file says how to start
it and open the result.

`tools/tf-unusuals.py` exports the Unusual hat effects from the game's
particle files, as JSON and WebP under
`apps/web/public/assets/renown/tf/unusuals/`. Those files are Valve's work
too, so all of the folder, JSON included, is a TF2 file here. `index.json`
lists the effects the site can play; without the folder no hat shows one.
