import { SiteFooter } from "@/components/site-footer";
import { SiteHeader } from "@/components/site-header";

/*
 * The docs home wears the renown.tf header and footer in place of Fumadocs'
 * HomeLayout navbar; nothing on the page needs the HomeLayout context, so the
 * landmarks stay plain: header, main, footer.
 */
export default function Layout({ children }: LayoutProps<"/">) {
	return (
		<>
			<SiteHeader />
			<main className="flex flex-1 flex-col">{children}</main>
			<SiteFooter />
		</>
	);
}
