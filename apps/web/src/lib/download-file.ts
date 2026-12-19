// Saving a file where you are, with progress for the download button (#224).

/** Reads a response body and reports how far it got, from 0 to 1. Without a
 * length the progress creeps toward 0.9 with each chunk, so the button still
 * moves; it reaches 1 when the body is done. */
export async function readWithProgress(
	response: Response,
	report: (progress: number) => void
): Promise<Blob> {
	const total = Number(response.headers.get("content-length")) || 0;
	const type = response.headers.get("content-type") ?? "";
	if (!response.body) {
		const blob = await response.blob();
		report(1);
		return blob;
	}
	const reader = response.body.getReader();
	const parts: BlobPart[] = [];
	let loaded = 0;
	let guess = 0;
	for (;;) {
		const { done, value } = await reader.read();
		if (done) {
			break;
		}
		parts.push(value);
		loaded += value.byteLength;
		guess += (0.9 - guess) * 0.25;
		report(total > 0 ? Math.min(1, loaded / total) : guess);
	}
	report(1);
	return new Blob(parts, { type });
}

/** Saves a file where you are, as a link with a download name does. */
export function saveBlob(blob: Blob, name: string) {
	const url = URL.createObjectURL(blob);
	const link = document.createElement("a");
	link.href = url;
	link.download = name;
	link.click();
	// The click starts the save on its own tick: the address can go after it.
	setTimeout(() => URL.revokeObjectURL(url), 0);
}

/** Fetches a file and saves it, reporting progress on the way. */
export async function downloadFile(
	href: string,
	name: string,
	report: (progress: number) => void
) {
	const response = await fetch(href);
	if (!response.ok) {
		throw new Error(`The download failed: ${response.status}`);
	}
	saveBlob(await readWithProgress(response, report), name);
}
