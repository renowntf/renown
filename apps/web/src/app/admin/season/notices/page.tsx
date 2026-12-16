import { redirect } from "next/navigation";

/** The page's address before the Season area had its strip. */
export default function Page() {
	redirect("/admin/season/announcements");
}
