// Expiry choices and who may pick them. Shared by the dashboard form and the create
// endpoints; the server always re-checks with resolveExpiry(). Rules: docs/specs/mvp.md (Limits).
// Pure module: no Nuxt auto-imports.

const MINUTE_MS = 60 * 1000;
const HOUR_MS = 60 * MINUTE_MS;
const DAY_MS = 24 * HOUR_MS;

/** Fixed durations, not calendar months: 1 month is 30 days, 1 year is 365 days. */
export const EXPIRY_PRESETS = [
  { id: '10m', label: '10 minutes', ms: 10 * MINUTE_MS },
  { id: '1h', label: '1 hour', ms: HOUR_MS },
  { id: '1d', label: '1 day', ms: DAY_MS },
  { id: '1w', label: '1 week', ms: 7 * DAY_MS },
  { id: '2w', label: '2 weeks', ms: 14 * DAY_MS },
  { id: '1mo', label: '1 month', ms: 30 * DAY_MS },
  { id: '1y', label: '1 year', ms: 365 * DAY_MS },
  { id: 'never', label: 'Never', ms: null },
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

/** "7 days", "1 year": the custom maximum, for messages. */
export function formatMaxDuration(ms: number): string {
  if (ms === 365 * DAY_MS) return '1 year';
  const days = Math.round(ms / DAY_MS);
  return `${days} day${days === 1 ? '' : 's'}`;
}

/**
 * Why a custom expiry is out of range for `policy`, or null if it's fine. The form
 * checks with no grace; the server allows `CLOCK_GRACE_MS` under the minimum.
 */
export function customExpiryError(at: Date | null, policy: ExpiryPolicy, now = new Date(), graceMs = 0): string | null {
  const earliest = now.getTime() + policy.customMinMs - graceMs;
  const latest = now.getTime() + policy.customMaxMs;
  if (!at || Number.isNaN(at.getTime()) || at.getTime() < earliest || at.getTime() > latest) {
    return `Choose a time between 30 minutes and ${formatMaxDuration(policy.customMaxMs)} from now.`;
  }
  return null;
}

/** A choice the user isn't allowed to make. `message` is shown to them. */
export class ExpiryNotAllowedError extends Error {
  override name = 'ExpiryNotAllowedError';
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
    if (!policy.allowNever) throw new ExpiryNotAllowedError('Permanent content is not allowed.');
    return null;
  }

  if (input.expiry === 'custom') {
    const at = input.expiresAt ? new Date(input.expiresAt) : null;
    const message = customExpiryError(at, policy, now, CLOCK_GRACE_MS);
    if (message) throw new ExpiryNotAllowedError(message);
    return at!;
  }

  const preset = EXPIRY_PRESETS.find((p) => p.id === input.expiry);
  if (!preset || preset.ms === null || !policy.presets.has(preset.id)) {
    throw new ExpiryNotAllowedError(`Content can expire in at most ${formatMaxDuration(policy.customMaxMs)}.`);
  }
  return new Date(now.getTime() + preset.ms);
}
