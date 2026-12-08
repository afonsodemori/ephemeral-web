// Operator notifications through Resend's HTTP API (no SDK). Spec: docs/specs/abuse.md (Abuse handling).

export interface Email {
  subject: string;
  text: string;
}

/**
 * Sends a plain-text email to the operator (`NUXT_ABUSE_NOTIFY_TO`). Without
 * `NUXT_EMAIL_API_KEY` (dev, tests) it only logs the email and makes no request.
 * Returns true once the provider accepted the email, false if it was only logged.
 * Throws if the provider refuses it or can't be reached.
 */
export async function sendEmail({ subject, text }: Email): Promise<boolean> {
  const { emailApiKey, emailApiUrl, emailFrom, abuseNotifyTo } = useRuntimeConfig();

  if (!emailApiKey) {
    console.info(`[notify] no NUXT_EMAIL_API_KEY, email not sent:\nSubject: ${subject}\n\n${text}`);
    return false;
  }

  await $fetch(emailApiUrl, {
    method: 'POST',
    headers: { Authorization: `Bearer ${emailApiKey}` },
    body: { from: emailFrom, to: [abuseNotifyTo], subject, text },
    timeout: 10_000,
    retry: 0,
  });
  return true;
}
