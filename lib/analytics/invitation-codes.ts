/**
 * Keeps the code of an invitation out of everything sent to analytics: whoever has it can join.
 * Every invitation counts as `/join`.
 */

import type { PostHogOptions } from 'posthog-react-native';

type BeforeSend = Extract<PostHogOptions['before_send'], (...args: never[]) => unknown>;

const SLASH = '(?:/|%2F)';
const LINK = new RegExp(`(${SLASH}join)${SLASH}[a-z0-9]+`, 'gi');
const API_ROUTE = new RegExp(`(plan-groups${SLASH}invitations${SLASH})[a-z0-9]+`, 'gi');

const clean = (value: unknown): unknown => {
  if (typeof value === 'string') return value.replace(API_ROUTE, '$1:code').replace(LINK, '$1');
  if (Array.isArray(value)) return value.map(clean);
  if (value === null || typeof value !== 'object' || value instanceof Date) return value;
  return Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, clean(inner)]));
};

export const withoutInvitationCodes: BeforeSend = (event) => clean(event) as typeof event;
