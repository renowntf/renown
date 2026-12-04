import { createDateLookup } from "./content-history";
import { createContentTimestampReader } from "./content-timestamps";

const readPageDate = createContentTimestampReader(
	createDateLookup(process.cwd()),
);

/**
 * The docs collection's `lastModified` option: each page's last commit date,
 * from Git in a full clone and from the committed content-timestamps.json in
 * the Docker build (no .git) or a shallow clone. A page missing from both gets
 * no date rather than a failed build or the file's copy time.
 *
 * fumadocs-mdx 15.3 calls a function given here (its loader's
 * `resolveLastModified` accepts `boolean | LastModifiedFn`), but the macro
 * API's option type only admits `true`, which is also what types
 * `page.data.lastModified` as a Date. The cast states that type; the value is
 * the reader.
 */
export const pageLastModified = readPageDate as unknown as true;
