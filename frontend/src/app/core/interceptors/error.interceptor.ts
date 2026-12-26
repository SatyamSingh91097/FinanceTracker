import { HttpErrorResponse, HttpInterceptorFn } from '@angular/common/http';
import { inject } from '@angular/core';
import { catchError, throwError } from 'rxjs';
import { ProblemDetails } from '../models/models';
import { ToastService } from '../services/toast.service';
import { SKIP_ERROR_TOAST } from './http-context';

/** Turns HTTP failures into user-friendly toasts. Field errors (400 + errors) are left to forms. */
export const errorInterceptor: HttpInterceptorFn = (req, next) => {
  const toast = inject(ToastService);
  return next(req).pipe(
    catchError((err: unknown) => {
      if (err instanceof HttpErrorResponse && !req.context.get(SKIP_ERROR_TOAST) && err.status !== 401) {
        toast.error(describeHttpError(err));
      }
      return throwError(() => err);
    }),
  );
};

export function describeHttpError(err: HttpErrorResponse): string {
  const problem = (err.error ?? {}) as ProblemDetails;
  switch (err.status) {
    case 0: return 'Cannot reach the server. Check your connection and try again.';
    case 403: return problem.title ?? 'You do not have permission to do that.';
    case 404: return problem.title ?? 'The item no longer exists.';
    case 429: return 'Too many requests. Please wait a moment.';
    case 400: {
      const first = problem.errors ? Object.values(problem.errors)[0]?.[0] : undefined;
      return first ?? problem.title ?? 'Please check the highlighted fields.';
    }
    default:
      if (err.status >= 500) return `Something went wrong on our side${problem.traceId ? ` (ref ${problem.traceId})` : ''}.`;
      return problem.title ?? 'Request failed.';
  }
}

/** Maps server validation errors onto form controls (camelCase keys match control names). */
export function serverFieldErrors(err: unknown): Record<string, string> {
  if (!(err instanceof HttpErrorResponse) || err.status !== 400) return {};
  const errors = (err.error as ProblemDetails)?.errors ?? {};
  return Object.fromEntries(Object.entries(errors).map(([k, v]) => [k, v[0]]));
}
