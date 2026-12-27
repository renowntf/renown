// The robot event game servers count bounties with. It lives apart from the
// robot roster (mvm-robots.ts, 180 KB): the contract tables every page loads
// need this name and not the roster.

/** The plugin's event when mercs help destroy a robot (kill, assist or
 * damage). Filters: robot (the robot's id), robot_class, robot_icon, giant,
 * boss, wave, attacker_class, side ("attack" on an Attack on Teufort Attack
 * mission, else "defend"), charge (the charged tier: "stock", "overcharged",
 * "megacharged" or "chaos"). */
export const ROBOT_DESTROYED_EVENT = "renown_robot_destroyed";
