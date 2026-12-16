const STARTS_WITH_THE = /^the\s/i;

/** A name inside a sentence, with one "the": "the Shotgun", "The Pain Train". */
export function withThe(name: string): string {
	return STARTS_WITH_THE.test(name) ? name : `the ${name}`;
}
