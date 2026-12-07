<script setup lang="ts">
  const title = 'Privacy Policy · Ephemeral';
  const description = 'What data Ephemeral keeps, why, for how long, and your rights.';
  useSeoMeta({ title, description, ogTitle: title, ogDescription: description });
</script>

<template>
  <LegalPage title="Privacy Policy">
    <p>
      This policy explains what personal data Ephemeral keeps, why, and for how long. It also explains your rights under
      the General Data Protection Regulation (GDPR) and Spanish data protection law.
    </p>

    <h2>1. Who is responsible</h2>
    <p>
      The data controller is {{ legal.operator }}, a private individual in {{ legal.country }}. For anything about your
      data, write to
      <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
      and you will get an answer within one month.
    </p>

    <h2>2. What data is kept</h2>
    <ul>
      <li>
        <strong>Your account:</strong>
        the ID that Google gives your Google account (a number, not your email address) and a random account number that
        Ephemeral creates for you and shows in your account menu. Also when you first and last signed in, and whether
        your account is banned.
      </li>
      <li>
        <strong>What you create:</strong>
        the URLs you shorten and the text of your pastes, each with its short key, the account that created it, and when
        it was created, expires and was deleted. If you password-protect an item, a one-way hash of the password is
        kept, never the password itself. Protected items are not encrypted: the password only controls who can open
        them.
      </li>
      <li>
        <strong>Abuse reports:</strong>
        the key reported, the reason and details, and an email address if the reporter chooses to give one. Reports do
        not store IP addresses, and do not need an account. To limit abuse of the report form, the sender's IP address
        is kept in memory for up to an hour and never written to disk.
      </li>
      <li>
        <strong>Server logs:</strong>
        the web server logs each request, including your IP address (the address your device connects from), the address
        requested and the browser's user agent.
      </li>
    </ul>
    <p>
      When you sign in, Google sends Ephemeral your Google account ID, your name and the address of your profile
      picture. Your name is not kept. The address of your picture is kept only in your session cookie, to show the
      picture in the header, and your browser loads the picture from Google. Ephemeral does not ask for or receive your
      email address, and it cannot access anything else in your Google account.
    </p>

    <h2>3. Why, and on what legal basis</h2>
    <ul>
      <li>
        Your account and what you create are needed to provide the service you signed up for: performance of a contract
        (GDPR art. 6(1)(b)).
      </li>
      <li>
        Abuse reports, bans and server logs protect users and the service from phishing, malware and other abuse:
        legitimate interest (GDPR art. 6(1)(f)).
      </li>
    </ul>

    <h2>4. How long it is kept</h2>
    <ul>
      <li>
        <strong>Links and pastes:</strong>
        kept until they expire or you delete them. You choose the expiry when you create an item, at most
        {{ legal.maxExpiryDays }} days away, and it is shown in your dashboard. Within an hour of expiry, the URL or
        text, the password hash and the account that created it are wiped. Only the short key and its timestamps stay,
        so that the key is never given to someone else. If you delete an item yourself, it is wiped right away.
      </li>
      <li>
        <strong>Your account:</strong>
        until you ask for it to be deleted.
      </li>
      <li>
        <strong>Abuse reports:</strong>
        {{ legal.reportRetentionDays }} days.
      </li>
      <li>
        <strong>Server logs:</strong>
        at most {{ legal.logRetentionDays }} days.
      </li>
      <li>
        <strong>Backups:</strong>
        the database is backed up and backups are kept for at most {{ legal.backupRetentionDays }} days. Data that has
        been wiped or deleted can stay in a backup until that backup is removed.
      </li>
    </ul>

    <h2>5. Cookies</h2>
    <p>
      Ephemeral sets only strictly necessary cookies, so it does not ask for consent. One session cookie keeps you
      signed in, and lasts until you sign out or close your browser. It holds your account number and the address of
      your profile picture. While you sign in, a second cookie protects the Google sign-in against forgery, and expires
      after 10 minutes. A third cookie, named lang, remembers the language you picked in the footer, for one year. It is
      set only when you pick one. Otherwise the site follows your browser's language. There are no analytics, ads or
      tracking.
    </p>

    <h2>6. Who else handles your data</h2>
    <ul>
      <li>
        <strong>Oracle Cloud</strong>
        hosts the servers and the database, in Madrid, Spain.
      </li>
      <li>
        <strong>Google</strong>
        handles the sign-in and serves your profile picture. Its own privacy policy applies to your Google account.
      </li>
      <li>
        <strong>Resend</strong>
        delivers the email that tells the operator about a new abuse report. That email contains the report.
      </li>
      <li>
        <strong>Cloudflare</strong>
        protects access to the staging environment, which only the operator uses.
      </li>
    </ul>
    <p>Your data is not sold or shared for advertising.</p>

    <h2>7. Your rights</h2>
    <p>
      You can ask for access to your data, and for it to be corrected, deleted or exported. You can also object to its
      use or ask for it to be restricted. You can delete your links and pastes yourself from your dashboard. To delete
      your account, or for any other request, write to
      <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
      and include your account number, shown in your account menu. You may be asked to show that the account is yours,
      so that nobody can act on someone else's data.
    </p>
    <p>
      If you think your data is handled unlawfully, you can complain to a data protection authority. In Spain that is
      the
      <a href="https://www.aepd.es" rel="noopener" target="_blank">Agencia Española de Protección de Datos</a>
      (AEPD).
    </p>

    <h2>8. Changes to this policy</h2>
    <p>
      This policy will change when the service changes, for example when new features keep data in new ways. The date at
      the top shows the latest version.
    </p>
  </LegalPage>
</template>
