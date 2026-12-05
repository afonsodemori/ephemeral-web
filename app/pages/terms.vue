<script setup lang="ts">
  const title = 'Terms of Use · Ephemeral';
  const description = 'The terms for using Ephemeral, a service for short links and text pastes that expire.';
  useSeoMeta({ title, description, ogTitle: title, ogDescription: description });
</script>

<template>
  <LegalPage title="Terms of Use">
    <p>
      These terms apply when you use Ephemeral. By signing in, you agree to them. The
      <NuxtLink to="/privacy">Privacy Policy</NuxtLink>
      explains what data the service keeps about you.
    </p>

    <h2>1. The service</h2>
    <p>
      Ephemeral lets you shorten a link or share a text paste through a short URL. It is operated by
      {{ legal.operator }}, a private individual in {{ legal.country }}. It is a free service, offered as it is.
    </p>

    <h2>2. Your account</h2>
    <p>
      You sign in with your Google account. Anyone can open a short link or a paste, but only signed-in users can create
      them. You are responsible for what you create with your account. You must be at least 14 years old to sign in.
    </p>

    <h2>3. Acceptable use</h2>
    <p>Do not use Ephemeral to create or share:</p>
    <ul>
      <li>phishing, scams or links that pretend to be someone else;</li>
      <li>malware, or links to it;</li>
      <li>spam;</li>
      <li>illegal content;</li>
      <li>harassment, threats or hate directed at people;</li>
      <li>content that infringes copyright or other rights of others.</li>
    </ul>
    <p>
      Do not try to disrupt the service, get around its limits, or access other users' data. To report content that
      breaks these rules, use the
      <NuxtLink to="/report">report form</NuxtLink>
      or write to
      <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
      with the short URL and the reason.
    </p>

    <h2>4. Content expires</h2>
    <p>
      Every link and paste you create has an expiry date, which you choose when you create it, at most
      {{ legal.maxExpiryDays }} days away. After that its short URL stops working and its content is deleted. Content
      may also be removed or disabled earlier: by you, from your dashboard, or by the operator, for example after an
      abuse report. Do not use Ephemeral to store anything you need to keep.
    </p>
    <p>
      You can protect a link or paste with a password. A password limits who can open it, but the content is not
      encrypted. Lost passwords cannot be recovered.
    </p>

    <h2>5. Disabling content and accounts</h2>
    <p>
      The operator may disable links or pastes, and ban accounts, that break these terms or put other people at risk.
      This can happen without notice.
    </p>

    <h2>6. No warranty, limited liability</h2>
    <p>
      Ephemeral is provided free of charge and without any warranty. It may be unavailable, lose data or stop at any
      time. To the extent the law allows, the operator is not liable for any loss or damage from using the service, or
      from content that other users create. Nothing in these terms limits rights that you have under mandatory consumer
      protection law.
    </p>

    <h2>7. Governing law</h2>
    <p>
      These terms are governed by the law of {{ legal.country }}. If you are a consumer, you also keep the protection of
      the mandatory rules of the country where you live.
    </p>

    <h2>8. Changes to these terms</h2>
    <p>
      These terms may change, for example when the service gains new features. The date at the top shows the latest
      version. If you keep using Ephemeral after a change, the new terms apply.
    </p>

    <h2>9. Contact</h2>
    <ul>
      <li>
        Abuse reports:
        <NuxtLink to="/report">report form</NuxtLink>
        or
        <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
      </li>
      <li>
        Your data and privacy:
        <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
      </li>
    </ul>
  </LegalPage>
</template>
