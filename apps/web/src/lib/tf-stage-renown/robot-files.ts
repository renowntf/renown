// Where the robot models are. On its own, without the stage's code
// (robot.ts): the pages that name a robot's model draw it only later.

/** The robot models, robots/models/<model>.glb. */
const ROBOT_MODEL_URL = "/assets/renown/robots/models";

export function robotModelUrl(model: string): string {
	return `${ROBOT_MODEL_URL}/${model}.glb`;
}
