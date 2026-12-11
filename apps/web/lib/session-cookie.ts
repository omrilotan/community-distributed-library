/**
 * The `__Host-` prefix is a browser-enforced promise: Secure, Path=/, and no
 * Domain, so the cookie belongs to this hostname alone. On a shared parent
 * domain that matters — a sibling community's subdomain can set a cookie on
 * the parent, and without the prefix a forged one of the same name would be
 * sent to us alongside the real one.
 *
 * In a file of its own, so the Worker's own code can know the name without
 * the framework.
 */
export const SESSION_COOKIE = "__Host-session";
