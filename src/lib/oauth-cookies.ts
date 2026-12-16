/**
 * Cookie names shared by the sign-in routes and their callbacks. They live here, not in the route
 * files, because a route file may export only route handlers and route config.
 */
export const GOOGLE_STATE_COOKIE = "gdash_oauth_state";
export const GOOGLE_RETURN_COOKIE = "gdash_oauth_return";
export const FATSECRET_STATE_COOKIE = "fatsecret_diary_state";
