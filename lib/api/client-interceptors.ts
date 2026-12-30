/**
 * Client Interceptors Module
 *
 * Sets up HTTP interceptors for the generated API client.
 * Handles:
 * - Automatic token injection in request headers
 * - 401 response handling with automatic token refresh and retry
 * - Network error tracking with PostHog (4xx/5xx responses)
 *
 * NOTE: The generated client uses @hey-api/client-fetch (Fetch API), not axios.
 * Interceptors are implemented using the client's middleware system.
 */

import { resolveApiBaseUrl } from '@/lib/api/base-url';
import { client } from '@/src/api/generated/client.gen';
import type { ResolvedRequestOptions } from '@/src/api/generated/client/types.gen';
import { getAccessToken } from '@/lib/auth/token-storage';
// refreshAccessToken removed per D-005 — access token IS the persistent session.
// 401 means the token is genuinely revoked or expired (after 90 days); no
// transparent refresh path. Caller observes 401 in response and routes to login.

// Track retry attempts per request to prevent infinite loops
const retryAttempts = new WeakMap<Request, number>();

// In-memory token cache to avoid repeated AsyncStorage / SecureStore reads on
// every request once the user is signed in. A null value means "unknown" —
// the next interceptor invocation re-reads storage. This is what lets a
// post-login request pick up the token written by setAccessToken without
// requiring callers to remember to invalidate the cache. (VER-38)
let cachedToken: string | null = null;

/**
 * Clear the in-memory token cache.
 * Call after logout or when the token is known to be invalid.
 */
export function clearTokenCache(): void {
  cachedToken = null;
}

// PostHog instance for error tracking
// Set by setPostHogInstance function called from app initialization
let posthogInstance: { captureException: (error: unknown, context?: unknown) => void } | null = null;

/**
 * Set PostHog instance for error tracking
 * Called during app initialization after PostHog is set up
 */
export function setPostHogInstance(posthog: { captureException: (error: unknown, context?: unknown) => void } | null) {
  posthogInstance = posthog;
}

/**
 * Request interceptor: Add Authorization header with access token.
 *
 * Exported for direct unit testing — production callers go through
 * `setupClientInterceptors()`, which wires this into the generated client.
 */
export async function requestInterceptor(
  request: Request,
  _options: ResolvedRequestOptions,
): Promise<Request> {
  // Re-read from storage whenever the cache is empty. Treating null as
  // "unknown" rather than a sticky "no token" answer is what makes the
  // first request after login pick up the freshly written token. The cache
  // still skips storage reads on the hot path once a token is known.
  if (cachedToken === null) {
    cachedToken = await getAccessToken();
  }
  const token = cachedToken;

  // If token exists and Authorization header not already set, add it
  if (token && !request.headers.has('Authorization')) {
    const headers = new Headers(request.headers);
    headers.set('Authorization', `Bearer ${token}`);

    // Create new request with updated headers
    return new Request(request, { headers });
  }

  return request;
}

/**
 * Check if a path is an auth endpoint that should skip error tracking
 */
function isAuthEndpoint(path: string): boolean {
  return (
    path.includes('/auth/login') ||
    path.includes('/auth/signup') ||
    path.includes('/auth/refresh')
  );
}

function isCoachDenial(path: string, status: number): boolean {
  return status === 403 && path === '/coach/me';
}

const COMMENT_ROUTE = /\/(comments|people)(\/|$)/;

/** What an error report calls a route: one about a comment or a person is never named by its ids */
const reportedAs = (path: string) => (COMMENT_ROUTE.test(path) ? 'comments' : path);

/** A refusal here says something about a person (their comment was refused, they were offered help), so it is not reported */
function isAnswerAboutAPerson(path: string, status: number): boolean {
  return status < 500 && COMMENT_ROUTE.test(path);
}

const ANSWER_STATUSES = [403, 404, 409];

/** An invitation that ended, a plan that is full, a person who is not in it: the screens say each one */
function isAnswerOfASharedPlan(path: string, status: number): boolean {
  return ANSWER_STATUSES.includes(status) && path.startsWith('/plan-groups/');
}

/**
 * Response interceptor: Handle 401 responses with token refresh and retry,
 * and track 4xx/5xx errors with PostHog
 */
async function responseInterceptor(
  response: Response,
  request: Request,
  _options: ResolvedRequestOptions,
): Promise<Response> {
  // Extract path from URL
  const url = new URL(request.url);
  const path = url.pathname;

  // Track 4xx/5xx errors (except 401) with PostHog
  if (response.status >= 400 && response.status !== 401) {
    if (
      response.status >= 500 ||
      !(
        isAuthEndpoint(path) ||
        isCoachDenial(path, response.status) ||
        isAnswerAboutAPerson(path, response.status) ||
        isAnswerOfASharedPlan(path, response.status)
      )
    ) {
      const endpoint = reportedAs(path);
      const errorContext = {
        context: 'network-error',
        statusCode: response.status,
        endpoint,
        method: request.method,
      };

      // Create error with status text
      const error = new Error(
        `HTTP ${response.status}: ${response.statusText || 'Network Error'} - ${request.method} ${endpoint}`
      );

      // Capture with PostHog if available
      posthogInstance?.captureException(error, errorContext);
    }
  }

  // Per D-005: no transparent refresh path. 401 surfaces to caller; AuthContext
  // observes via subsequent /auth/user check and clears state.
  return response;
}

const fetchNamingFailures = (request: Request): Promise<Response> =>
  fetch(request).catch((error: unknown) => {
    if (error instanceof Error) {
      Object.assign(error, {
        request: { url: reportedAs(new URL(request.url).pathname), method: request.method },
      });
    }
    throw error;
  });

/**
 * Set up client interceptors for authentication.
 *
 * Should be called once during app initialization, after QueryClient setup.
 * Configures both request and response interceptors on the global client instance.
 * Also sets the baseUrl from environment variable (overrides hardcoded value in generated client).
 */
export function setupClientInterceptors(): void {
  client.setConfig({ baseUrl: resolveApiBaseUrl() });
  client.setConfig({ fetch: fetchNamingFailures as typeof fetch });

  // Add request interceptor for token injection
  client.interceptors.request.use(requestInterceptor);

  // Add response interceptor for 401 handling and error tracking
  client.interceptors.response.use(responseInterceptor);
}
