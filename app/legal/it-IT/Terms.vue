<script setup lang="ts">
  // The Terms of Use in Italian: a translation, the English version binds (docs/specs/i18n.md, Legal pages).
  // Same sections and `legal` values as app/legal/en-US/Terms.vue.
  const country = legalCountry('it-IT');
</script>

<template>
  <p>
    Questi termini si applicano quando usi Ephemeral. Accedendo, li accetti.
    <NuxtLink to="/privacy">L’Informativa sulla privacy</NuxtLink>
    spiega quali dati il servizio conserva su di te.
  </p>

  <h2>1. Il servizio</h2>
  <p>
    Ephemeral ti permette di accorciare un link o di condividere un testo tramite un URL breve. È gestito da
    {{ legal.operator }}, una persona fisica residente in {{ country }}. È un servizio gratuito, offerto così com’è.
  </p>

  <h2>2. Il tuo account</h2>
  <p>
    Accedi con il tuo account Google. Chiunque può aprire un link breve o un testo, ma solo gli utenti che hanno
    effettuato l’accesso possono crearli. Sei responsabile di ciò che crei con il tuo account. Per accedere devi avere
    almeno 14 anni.
  </p>

  <h2>3. Uso accettabile</h2>
  <p>Non usare Ephemeral per creare o condividere:</p>
  <ul>
    <li>phishing, truffe o link che si spacciano per qualcun altro;</li>
    <li>malware, o link che vi rimandano;</li>
    <li>spam;</li>
    <li>contenuti illegali;</li>
    <li>molestie, minacce o odio rivolti a persone;</li>
    <li>contenuti che violano il diritto d’autore o altri diritti altrui.</li>
  </ul>
  <p>
    Non cercare di interferire con il servizio, di aggirarne i limiti o di accedere ai dati di altri utenti. Per
    segnalare contenuti che violano queste regole, usa il
    <NuxtLink to="/report">modulo di segnalazione</NuxtLink>
    oppure scrivi a
    <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    indicando l’URL breve e il motivo.
  </p>

  <h2>4. I contenuti scadono</h2>
  <p>
    Ogni link e ogni testo che crei ha una data di scadenza, che scegli al momento della creazione, al massimo tra
    {{ legal.maxExpiryDays }} giorni. Dopo, il suo URL breve smette di funzionare e il suo contenuto viene eliminato. I
    contenuti possono anche essere rimossi o disattivati prima: da te, dal tuo pannello, o dall’operatore, ad esempio
    dopo una segnalazione di abuso. Non usare Ephemeral per conservare qualcosa che ti serve tenere.
  </p>
  <p>
    Puoi proteggere un link o un testo con una password. Una password limita chi può aprirlo, ma il contenuto non è
    cifrato. Le password perse non possono essere recuperate.
  </p>

  <h2>5. Disattivazione di contenuti e account</h2>
  <p>
    L’operatore può disattivare link o testi, e bloccare account, che violano questi termini o mettono a rischio altre
    persone. Può accadere senza preavviso.
  </p>

  <h2>6. Nessuna garanzia, responsabilità limitata</h2>
  <p>
    Ephemeral è fornito gratuitamente e senza alcuna garanzia. Può non essere disponibile, perdere dati o cessare in
    qualsiasi momento. Nei limiti consentiti dalla legge, l’operatore non è responsabile di perdite o danni derivanti
    dall’uso del servizio, né dei contenuti creati da altri utenti. Nulla in questi termini limita i diritti che ti
    riconoscono le norme inderogabili a tutela dei consumatori.
  </p>

  <h2>7. Legge applicabile</h2>
  <p>
    Questi termini sono regolati dalla legge in vigore in {{ country }}. Se sei un consumatore, conservi anche la tutela
    delle norme inderogabili del paese in cui vivi.
  </p>

  <h2>8. Modifiche a questi termini</h2>
  <p>
    Questi termini possono cambiare, ad esempio quando il servizio si arricchisce di nuove funzioni. La data in alto
    indica la versione più recente. Se continui a usare Ephemeral dopo una modifica, si applicano i nuovi termini.
  </p>

  <h2>9. Contatti</h2>
  <ul>
    <li>
      Segnalazioni di abuso:
      <NuxtLink to="/report">modulo di segnalazione</NuxtLink>
      o
      <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    </li>
    <li>
      I tuoi dati e la tua privacy:
      <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    </li>
  </ul>
</template>
