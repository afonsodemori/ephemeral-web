<script setup lang="ts">
  // The Terms of Use in Catalan: a translation, the English version binds (docs/specs/i18n.md, Legal pages).
  // Same sections and `legal` values as app/legal/en-US/Terms.vue.
  const country = legalCountry('ca-ES');
</script>

<template>
  <p>
    Aquestes condicions s’apliquen quan utilitzes Ephemeral. En iniciar la sessió, les acceptes. La
    <NuxtLink to="/privacy">Política de privadesa</NuxtLink>
    explica quines dades guarda el servei sobre tu.
  </p>

  <h2>1. El servei</h2>
  <p>
    Ephemeral et permet escurçar un enllaç o compartir un text amb una URL curta. L’opera {{ legal.operator }}, una
    persona física resident a {{ country }}. És un servei gratuït, que s’ofereix tal com és.
  </p>

  <h2>2. El teu compte</h2>
  <p>
    Inicies la sessió amb el teu compte de Google. Qualsevol persona pot obrir un enllaç curt o un text, però només els
    usuaris que han iniciat la sessió en poden crear. Ets responsable del que crees amb el teu compte. Has de tenir com
    a mínim 14 anys per iniciar la sessió.
  </p>

  <h2>3. Ús acceptable</h2>
  <p>No utilitzis Ephemeral per crear ni compartir:</p>
  <ul>
    <li>pesca electrònica (phishing), estafes o enllaços que es facin passar per una altra persona;</li>
    <li>programari maliciós, o enllaços que hi portin;</li>
    <li>correu brossa;</li>
    <li>contingut il·legal;</li>
    <li>assetjament, amenaces o odi adreçats a persones;</li>
    <li>contingut que infringeixi els drets d’autor o altres drets de tercers.</li>
  </ul>
  <p>
    No intentis interrompre el servei, eludir-ne els límits ni accedir a les dades d’altres usuaris. Per denunciar
    contingut que incompleix aquestes normes, utilitza el
    <NuxtLink to="/report">formulari de denúncia</NuxtLink>
    o escriu a
    <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    amb la URL curta i el motiu.
  </p>

  <h2>4. El contingut caduca</h2>
  <p>
    Cada enllaç i cada text que crees té una data de caducitat, que tries en crear-lo, com a màxim d’aquí a
    {{ legal.maxExpiryDays }} dies. Després, la seva URL curta deixa de funcionar i el seu contingut s’elimina. El
    contingut també es pot retirar o desactivar abans: tu mateix, des del teu tauler, o l’operador, per exemple després
    d’una denúncia d’abús. No utilitzis Ephemeral per desar res que necessitis conservar.
  </p>
  <p>
    Pots protegir un enllaç o un text amb una contrasenya. Una contrasenya limita qui el pot obrir, però el contingut no
    està xifrat. Les contrasenyes perdudes no es poden recuperar.
  </p>

  <h2>5. Desactivació de contingut i de comptes</h2>
  <p>
    L’operador pot desactivar enllaços o textos, i bloquejar comptes, que incompleixin aquestes condicions o posin en
    perill altres persones. Això pot passar sense avís previ.
  </p>

  <h2>6. Sense garantia, responsabilitat limitada</h2>
  <p>
    Ephemeral s’ofereix de franc i sense cap garantia. Pot no estar disponible, perdre dades o deixar de funcionar en
    qualsevol moment. En la mesura que ho permeti la llei, l’operador no és responsable de cap pèrdua o dany derivats de
    l’ús del servei, ni del contingut que creïn altres usuaris. Res d’aquestes condicions limita els drets que et
    reconeix la normativa imperativa de protecció dels consumidors.
  </p>

  <h2>7. Llei aplicable</h2>
  <p>
    Aquestes condicions es regeixen per la legislació vigent a {{ country }}. Si ets consumidor, també conserves la
    protecció de les normes imperatives del país on visquis.
  </p>

  <h2>8. Canvis en aquestes condicions</h2>
  <p>
    Aquestes condicions poden canviar, per exemple quan el servei incorpori funcions noves. La data de dalt indica la
    versió més recent. Si continues utilitzant Ephemeral després d’un canvi, s’apliquen les condicions noves.
  </p>

  <h2>9. Contacte</h2>
  <ul>
    <li>
      Denúncies d’abús:
      <NuxtLink to="/report">formulari de denúncia</NuxtLink>
      o
      <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    </li>
    <li>
      Les teves dades i la teva privadesa:
      <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    </li>
  </ul>
</template>
