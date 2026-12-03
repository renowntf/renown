/** "scout" to "Scout": the first letter up, the rest as it is. */
export function sentenceCase(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}
