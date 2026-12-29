# Callouts: internal notes

`!callout` (and `!callouts`) opens a menu of places on the current map. The
place a merc picks gets TF2's annotation marker for everyone who is not on the
robots' team, with the merc's name and the distance, for 8 seconds; the same
merc waits 10 seconds for the next one. `renown/callouts.inc` has the menu and
the markers, `renown/callouts_places.inc` finds the places: the bomb path's
arrow holograms give Front, Left flank and Right flank, and the bomb hatch or
capture zones, control points, Upgrade Stations, the robots' spawn and full
health kits are the map's own entities. A place the map lacks is left out.

`configs/renown_callouts.cfg` names more places per map, by the targetname of
an entity or by coordinates; they come first in the menu. It is read again on
each `!callout`, so an edit works at once.

The log says `Renown callouts: 9 places on mvm_decoy` with one line per place
the first time the menu opens on a map, and one line for each marker. The
switch for the markers on the last robots of a wave, which `!callouts` was
until #199, is `!markers`.
