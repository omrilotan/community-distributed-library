/**
 * What the proxy tells the page it is about to run (proxy.ts sets these on
 * the request, always overwriting what a visitor sent). Kept apart from the
 * proxy so a page can name a header without pulling the proxy in.
 */

/** The filters just changed, so the page keeps them on the member. */
export const BROWSE_CHANGED_HEADER = "x-cdl-browse";
/** What the robots header says, so the layout's meta tag agrees. */
export const ROBOTS_HEADER = "x-cdl-robots";

/**
 * No library is for search engines: a neighbourhood's library is found by
 * invitation, and only the project's front door (the bare domain) is public.
 * Every page says so, in a header and in a meta tag.
 */
export const ROBOTS = "noindex, nofollow";
