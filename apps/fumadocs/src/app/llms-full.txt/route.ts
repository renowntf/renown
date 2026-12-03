import { appDescription, appName, siteUrl } from "@/lib/shared";
import { getLLMText, getWrittenPages } from "@/lib/source";

export const revalidate = false;

export async function GET() {
	const pages = await Promise.all(getWrittenPages().map(getLLMText));
	const header = `# ${appName} documentation (full text)

> ${appDescription}

Every docs page in plain Markdown, separated by "---". The index is at ${siteUrl}/llms.txt.

---

`;

	return new Response(header + pages.join("\n\n---\n\n"), {
		headers: { "Content-Type": "text/markdown; charset=utf-8" },
	});
}
