<script setup lang="ts">
  // The Privacy Policy in Italian: a translation, the English version binds (docs/specs/i18n.md, Legal pages).
  // Same sections and `legal` values as app/legal/en-US/Privacy.vue.
  const country = legalCountry('it-IT');
</script>

<template>
  <p>
    Questa informativa spiega quali dati personali conserva Ephemeral, perché e per quanto tempo. Spiega anche i tuoi
    diritti ai sensi del Regolamento generale sulla protezione dei dati (GDPR) e della normativa spagnola sulla
    protezione dei dati.
  </p>

  <h2>1. Titolare del trattamento</h2>
  <p>
    Il titolare del trattamento è {{ legal.operator }}, una persona fisica residente in {{ country }}. Per qualsiasi
    questione sui tuoi dati, scrivi a
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    e riceverai una risposta entro un mese.
  </p>

  <h2>2. Quali dati vengono conservati</h2>
  <ul>
    <li>
      <strong>Il tuo account:</strong>
      l’ID che Google assegna al tuo account Google (un numero, non il tuo indirizzo email) e un numero di account
      casuale che Ephemeral crea per te e mostra nel menu del tuo account. Inoltre, quando hai effettuato l’accesso per
      la prima e per l’ultima volta, e se il tuo account è bloccato.
    </li>
    <li>
      <strong>Ciò che crei:</strong>
      gli URL che accorci e il contenuto dei tuoi testi, ciascuno con la sua chiave breve, l’account che l’ha creato, e
      quando è stato creato, quando scade e quando è stato eliminato. Se proteggi un elemento con una password, viene
      conservato un hash unidirezionale della password, mai la password stessa. Gli elementi protetti non sono cifrati:
      la password controlla solo chi può aprirli.
    </li>
    <li>
      <strong>Segnalazioni di abuso:</strong>
      la chiave segnalata, il motivo e i dettagli, e un indirizzo email se chi segnala sceglie di fornirlo. Le
      segnalazioni non memorizzano indirizzi IP e non richiedono un account. Per limitare gli abusi del modulo di
      segnalazione, l’indirizzo IP di chi invia viene tenuto in memoria per un massimo di un’ora e non viene mai scritto
      su disco.
    </li>
    <li>
      <strong>Log del server:</strong>
      il server web registra ogni richiesta, compreso il tuo indirizzo IP (l’indirizzo da cui si collega il tuo
      dispositivo), l’indirizzo richiesto e lo user agent del browser.
    </li>
  </ul>
  <p>
    Quando accedi, Google invia a Ephemeral l’ID del tuo account Google, il tuo nome e l’indirizzo della tua immagine
    del profilo. Il tuo nome non viene conservato. L’indirizzo dell’immagine viene conservato solo nel cookie di
    sessione, per mostrare l’immagine nell’intestazione, e il tuo browser carica l’immagine da Google. Ephemeral non
    chiede né riceve il tuo indirizzo email, e non può accedere a nient’altro del tuo account Google.
  </p>

  <h2>3. Perché, e su quale base giuridica</h2>
  <ul>
    <li>
      Il tuo account e ciò che crei sono necessari per fornire il servizio a cui ti sei iscritto: esecuzione di un
      contratto (art. 6, par. 1, lett. b) GDPR).
    </li>
    <li>
      Le segnalazioni di abuso, i blocchi e i log del server proteggono gli utenti e il servizio da phishing, malware e
      altri abusi: legittimo interesse (art. 6, par. 1, lett. f) GDPR).
    </li>
  </ul>

  <h2>4. Per quanto tempo vengono conservati</h2>
  <ul>
    <li>
      <strong>Link e testi:</strong>
      conservati finché non scadono o non li elimini. Scegli la scadenza quando crei un elemento, al massimo tra
      {{ legal.maxExpiryDays }} giorni, e la vedi nel tuo pannello. Entro un’ora dalla scadenza vengono cancellati l’URL
      o il testo, l’hash della password e l’account che l’ha creato. Restano solo la chiave breve e le sue date, perché
      la chiave non venga mai assegnata a qualcun altro. Se elimini tu un elemento, viene cancellato subito.
    </li>
    <li>
      <strong>Il tuo account:</strong>
      finché non ne chiedi la cancellazione.
    </li>
    <li>
      <strong>Segnalazioni di abuso:</strong>
      {{ legal.reportRetentionDays }} giorni.
    </li>
    <li>
      <strong>Log del server:</strong>
      al massimo {{ legal.logRetentionDays }} giorni.
    </li>
    <li>
      <strong>Backup:</strong>
      il database viene sottoposto a backup e i backup sono conservati per un massimo di
      {{ legal.backupRetentionDays }} giorni. I dati cancellati o eliminati possono restare in un backup finché quel
      backup non viene rimosso.
    </li>
  </ul>

  <h2>5. Cookie</h2>
  <p>
    Ephemeral usa solo cookie strettamente necessari, quindi non chiede il consenso. Un cookie di sessione ti mantiene
    connesso e dura finché non esci o chiudi il browser. Contiene il tuo numero di account e l’indirizzo della tua
    immagine del profilo. Durante l’accesso, un secondo cookie protegge l’accesso con Google dalla contraffazione, e
    scade dopo 10 minuti. Un terzo cookie, chiamato lang, ricorda per un anno la lingua che hai scelto nel piè di
    pagina. Viene impostato solo quando ne scegli una. Altrimenti il sito segue la lingua del tuo browser. Non ci sono
    strumenti di analisi, pubblicità o tracciamento.
  </p>

  <h2>6. Chi altro tratta i tuoi dati</h2>
  <ul>
    <li>
      <strong>Oracle Cloud</strong>
      ospita i server e il database, a Madrid, in Spagna.
    </li>
    <li>
      <strong>Google</strong>
      gestisce l’accesso e fornisce la tua immagine del profilo. Al tuo account Google si applica la sua informativa
      sulla privacy.
    </li>
    <li>
      <strong>Resend</strong>
      recapita l’email che avvisa l’operatore di una nuova segnalazione di abuso. Quell’email contiene la segnalazione.
    </li>
    <li>
      <strong>Cloudflare</strong>
      protegge l’accesso all’ambiente di prova, che usa solo l’operatore.
    </li>
  </ul>
  <p>I tuoi dati non vengono venduti né condivisi a fini pubblicitari.</p>

  <h2>7. I tuoi diritti</h2>
  <p>
    Puoi chiedere l’accesso ai tuoi dati, la loro rettifica, cancellazione o esportazione. Puoi anche opporti al loro
    trattamento o chiederne la limitazione. Puoi eliminare tu stesso i tuoi link e testi dal tuo pannello. Per eliminare
    il tuo account, o per qualsiasi altra richiesta, scrivi a
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    indicando il tuo numero di account, che trovi nel menu del tuo account. Potrebbe esserti chiesto di dimostrare che
    l’account è tuo, perché nessuno possa intervenire sui dati di qualcun altro.
  </p>
  <p>
    Se ritieni che i tuoi dati siano trattati in modo illecito, puoi presentare un reclamo a un’autorità di protezione
    dei dati. In Spagna è
    <a href="https://www.aepd.es" rel="noopener" target="_blank">l’Agencia Española de Protección de Datos</a>
    (AEPD).
  </p>

  <h2>8. Modifiche a questa informativa</h2>
  <p>
    Questa informativa cambierà quando cambierà il servizio, ad esempio quando nuove funzioni conserveranno dati in modi
    nuovi. La data in alto indica la versione più recente.
  </p>
</template>
