// Expiry choices and who may pick them. Shared by the dashboard form and the create
// endpoints; the server always re-checks with resolveExpiry(). Rules: docs/specs/items.md (Limits).
// Pure module: no Nuxt auto-imports.

import type { ErrorCode, ErrorDetail, ErrorParams } from './error-codes';

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/**
 * Fixed durations, not calendar months: 1 month is 30 days, 1 year is 365 days. `duration` is what
 * the select shows, in the page's language (formatDuration()); "Never" is a message key there.
 */
export const EXPIRY_PRESETS = [
  { id: '10m', ms: 10 * MINUTE_MS, duration: { value: 10, unit: 'minute' } },
  { id: '1h', ms: HOUR_MS, duration: { value: 1, unit: 'hour' } },
  { id: '1d', ms: DAY_MS, duration: { value: 1, unit: 'day' } },
  { id: '1w', ms: 7 * DAY_MS, duration: { value: 1, unit: 'week' } },
  { id: '2w', ms: 14 * DAY_MS, duration: { value: 2, unit: 'week' } },
  { id: '1mo', ms: 30 * DAY_MS, duration: { value: 1, unit: 'month' } },
  { id: '1y', ms: 365 * DAY_MS, duration: { value: 1, unit: 'year' } },
  { id: 'never', ms: null, duration: null },
] as const;

export type ExpiryPresetId = (typeof EXPIRY_PRESETS)[number]['id'];
export type ExpiryChoice = ExpiryPresetId | 'custom';

/** Every value the API accepts for `expiry`, as the non-empty tuple `z.enum()` needs. */
export const EXPIRY_CHOICES: [ExpiryChoice, ...ExpiryChoice[]] = [
  'custom',
  ...EXPIRY_PRESETS.map((preset) => preset.id),
];
export const DEFAULT_EXPIRY: ExpiryChoice = '1w';

/** Earliest custom expiry, for everyone. Shorter lifetimes use the presets. */
export const CUSTOM_MIN_MS = 30 * MINUTE_MS;
/** Where the custom picker starts. */
export const CUSTOM_DEFAULT_MS = DAY_MS;
/**
 * Slack the server allows under the custom minimum, for time spent on the page and
 * clock skew. None above the maximum, so a user never gets past 7 days.
 */
export const CLOCK_GRACE_MS = 2 * MINUTE_MS;

export interface ExpiryPolicy {
  /** Presets with a duration this role may pick. */
  presets: ReadonlySet<ExpiryPresetId>;
  /** Whether `never` (no `expires_at`) is allowed. */
  allowNever: boolean;
  customMinMs: number;
  customMaxMs: number;
}

const USER_POLICY: ExpiryPolicy = {
  presets: new Set(['10m', '1h', '1d', '1w']),
  allowNever: false,
  customMinMs: CUSTOM_MIN_MS,
  customMaxMs: 7 * DAY_MS,
};

const ADMIN_POLICY: ExpiryPolicy = {
  presets: new Set(EXPIRY_PRESETS.filter((preset) => preset.ms !== null).map((preset) => preset.id)),
  allowNever: true,
  customMinMs: CUSTOM_MIN_MS,
  customMaxMs: 365 * DAY_MS,
};

/** What a role may pick. Pass the result of the server's `isAdmin()` (or `/api/me` in the app). */
export function expiryPolicy(isAdmin: boolean): ExpiryPolicy {
  return isAdmin ? ADMIN_POLICY : USER_POLICY;
}

/**
 * The shortest preset and the longest expiry `policy` allows, in milliseconds: the landing page's
 * "from 10 minutes to 7 days" for users, formatted in the page's language (#112).
 */
export function expiryRange(policy: ExpiryPolicy): { minMs: number; maxMs: number } {
  const presetMs = EXPIRY_PRESETS.flatMap((preset) =>
    preset.ms !== null && policy.presets.has(preset.id) ? [preset.ms] : [],
  );
  return { minMs: Math.min(...presetMs), maxMs: policy.customMaxMs };
}

/**
 * Why a custom expiry is out of range for `policy` (`expiry_out_of_range`, with the range in
 * milliseconds), or null if it's fine. The form checks with no grace; the server allows
 * `CLOCK_GRACE_MS` under the minimum.
 */
export function customExpiryError(
  at: Date | null,
  policy: ExpiryPolicy,
  now = new Date(),
  graceMs = 0,
): ErrorDetail | null {
  const earliest = now.getTime() + policy.customMinMs - graceMs;
  const latest = now.getTime() + policy.customMaxMs;
  if (!at || Number.isNaN(at.getTime()) || at.getTime() < earliest || at.getTime() > latest) {
    return { code: 'expiry_out_of_range', params: { minMs: policy.customMinMs, maxMs: policy.customMaxMs } };
  }
  return null;
}

/** A choice the user isn't allowed to make. The server answers 400 with its code and params. */
export class ExpiryNotAllowedError extends Error {
  override name = 'ExpiryNotAllowedError';

  constructor(
    readonly code: ErrorCode,
    readonly params?: ErrorParams,
  ) {
    super(code);
  }
}

export interface ExpiryInput {
  expiry: ExpiryChoice;
  /** ISO-8601 time, for `custom` only. */
  expiresAt?: string;
}

/**
 * The `expires_at` to store for a validated request: a date, or null for `never`.
 * Throws `ExpiryNotAllowedError` when the role may not pick that choice or time.
 */
export function resolveExpiry(input: ExpiryInput, isAdmin: boolean, now = new Date()): Date | null {
  const policy = expiryPolicy(isAdmin);

  if (input.expiry === 'never') {
    if (!policy.allowNever) throw new ExpiryNotAllowedError('expiry_never_not_allowed');
    return null;
  }

  if (input.expiry === 'custom') {
    const at = input.expiresAt ? new Date(input.expiresAt) : null;
    const error = customExpiryError(at, policy, now, CLOCK_GRACE_MS);
    if (error) throw new ExpiryNotAllowedError(error.code, error.params);
    return at!;
  }

  const preset = EXPIRY_PRESETS.find((p) => p.id === input.expiry);
  if (!preset || preset.ms === null || !policy.presets.has(preset.id)) {
    throw new ExpiryNotAllowedError('expiry_too_long', { maxMs: policy.customMaxMs });
  }
  return new Date(now.getTime() + preset.ms);
}
