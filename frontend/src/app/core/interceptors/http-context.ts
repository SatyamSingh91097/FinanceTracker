import { HttpContextToken } from '@angular/common/http';

/** Request must not carry a bearer token / must not trigger refresh-on-401. */
export const SKIP_AUTH = new HttpContextToken<boolean>(() => false);
/** Caller handles errors itself (e.g. forms showing field errors). */
export const SKIP_ERROR_TOAST = new HttpContextToken<boolean>(() => false);
