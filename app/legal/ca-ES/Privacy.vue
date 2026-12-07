<script setup lang="ts">
  // The Privacy Policy in Catalan: a translation, the English version binds (docs/specs/i18n.md, Legal pages).
  // Same sections and `legal` values as app/legal/en-US/Privacy.vue.
  const country = legalCountry('ca-ES');
</script>

<template>
  <p>
    Aquesta política explica quines dades personals guarda Ephemeral, per què i durant quant de temps. També explica els
    teus drets d’acord amb el Reglament general de protecció de dades (RGPD) i la normativa espanyola de protecció de
    dades.
  </p>

  <h2>1. Qui n’és el responsable</h2>
  <p>
    El responsable del tractament és {{ legal.operator }}, una persona física resident a {{ country }}. Per a qualsevol
    qüestió sobre les teves dades, escriu a
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    i rebràs una resposta en el termini d’un mes.
  </p>

  <h2>2. Quines dades es guarden</h2>
  <ul>
    <li>
      <strong>El teu compte:</strong>
      l’identificador que Google assigna al teu compte de Google (un número, no la teva adreça electrònica) i un número
      de compte aleatori que Ephemeral crea per a tu i mostra al menú del teu compte. També quan vas iniciar la sessió
      per primera i per última vegada, i si el teu compte està bloquejat.
    </li>
    <li>
      <strong>El que crees:</strong>
      les URL que escurces i el contingut dels teus textos, cadascun amb la seva clau curta, el compte que el va crear,
      i quan es va crear, quan caduca i quan es va eliminar. Si protegeixes un element amb contrasenya, se’n guarda un
      hash unidireccional, mai la contrasenya mateixa. Els elements protegits no estan xifrats: la contrasenya només
      controla qui els pot obrir.
    </li>
    <li>
      <strong>Denúncies d’abús:</strong>
      la clau denunciada, el motiu i els detalls, i una adreça electrònica si qui denuncia decideix donar-la. Les
      denúncies no guarden adreces IP i no requereixen cap compte. Per limitar l’abús del formulari de denúncia,
      l’adreça IP de qui l’envia es manté a la memòria com a màxim una hora i no s’escriu mai al disc.
    </li>
    <li>
      <strong>Registres del servidor:</strong>
      el servidor web registra cada sol·licitud, inclosa la teva adreça IP (l’adreça des de la qual es connecta el teu
      dispositiu), l’adreça sol·licitada i l’agent d’usuari del navegador.
    </li>
  </ul>
  <p>
    Quan inicies la sessió, Google envia a Ephemeral l’identificador del teu compte de Google, el teu nom i l’adreça de
    la teva foto de perfil. El teu nom no es guarda. L’adreça de la foto només es guarda a la teva galeta de sessió, per
    mostrar la foto a la capçalera, i el teu navegador carrega la foto des de Google. Ephemeral no demana ni rep la teva
    adreça electrònica, i no pot accedir a res més del teu compte de Google.
  </p>

  <h2>3. Per què, i amb quina base jurídica</h2>
  <ul>
    <li>
      El teu compte i el que crees són necessaris per prestar el servei en què et vas registrar: execució d’un contracte
      (art. 6.1.b RGPD).
    </li>
    <li>
      Les denúncies d’abús, els bloquejos i els registres del servidor protegeixen els usuaris i el servei de la pesca
      electrònica, el programari maliciós i altres abusos: interès legítim (art. 6.1.f RGPD).
    </li>
  </ul>

  <h2>4. Quant de temps es guarden</h2>
  <ul>
    <li>
      <strong>Enllaços i textos:</strong>
      es guarden fins que caduquen o els elimines. Tries la caducitat quan crees un element, com a màxim d’aquí a
      {{ legal.maxExpiryDays }} dies, i es mostra al teu tauler. Durant l’hora posterior a la caducitat s’esborren la
      URL o el text, el hash de la contrasenya i el compte que el va crear. Només es conserven la clau curta i les seves
      dates, perquè la clau no s’assigni mai a ningú altre. Si elimines un element tu mateix, s’esborra a l’instant.
    </li>
    <li>
      <strong>El teu compte:</strong>
      fins que en demanis la supressió.
    </li>
    <li>
      <strong>Denúncies d’abús:</strong>
      {{ legal.reportRetentionDays }} dies.
    </li>
    <li>
      <strong>Registres del servidor:</strong>
      com a màxim {{ legal.logRetentionDays }} dies.
    </li>
    <li>
      <strong>Còpies de seguretat:</strong>
      es fan còpies de seguretat de la base de dades, que es conserven com a màxim {{ legal.backupRetentionDays }}
      dies. Les dades esborrades o eliminades poden romandre en una còpia de seguretat fins que se suprimeixi aquella
      còpia.
    </li>
  </ul>

  <h2>5. Galetes</h2>
  <p>
    Ephemeral només utilitza galetes estrictament necessàries, per això no demana el consentiment. Una galeta de sessió
    manté la sessió iniciada i dura fins que la tanques o tanques el navegador. Conté el teu número de compte i l’adreça
    de la teva foto de perfil. Mentre inicies la sessió, una segona galeta protegeix l’inici de sessió amb Google contra
    falsificacions, i caduca al cap de 10 minuts. Una tercera galeta, anomenada lang, recorda durant un any l’idioma que
    has triat al peu de pàgina. Només es crea quan en tries un. Si no, el lloc segueix l’idioma del teu navegador. No hi
    ha analítica, publicitat ni seguiment.
  </p>

  <h2>6. Qui més tracta les teves dades</h2>
  <ul>
    <li>
      <strong>Oracle Cloud</strong>
      allotja els servidors i la base de dades, a Madrid (Espanya).
    </li>
    <li>
      <strong>Google</strong>
      gestiona l’inici de sessió i serveix la teva foto de perfil. Al teu compte de Google s’hi aplica la seva pròpia
      política de privadesa.
    </li>
    <li>
      <strong>Resend</strong>
      lliura el correu electrònic que avisa l’operador d’una nova denúncia d’abús. Aquest correu conté la denúncia.
    </li>
    <li>
      <strong>Cloudflare</strong>
      protegeix l’accés a l’entorn de proves, que només utilitza l’operador.
    </li>
  </ul>
  <p>Les teves dades no es venen ni es comparteixen amb finalitats publicitàries.</p>

  <h2>7. Els teus drets</h2>
  <p>
    Pots sol·licitar l’accés a les teves dades, i que es rectifiquin, se suprimeixin o s’exportin. També pots oposar-te
    al seu tractament o demanar-ne la limitació. Pots eliminar els teus enllaços i textos tu mateix des del teu tauler.
    Per eliminar el teu compte, o per a qualsevol altra sol·licitud, escriu a
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    i indica el teu número de compte, que apareix al menú del teu compte. És possible que et demanin que demostris que
    el compte és teu, perquè ningú no pugui actuar sobre les dades d’una altra persona.
  </p>
  <p>
    Si creus que les teves dades es tracten de manera il·lícita, pots presentar una reclamació davant d’una autoritat de
    protecció de dades. A Espanya és
    <a href="https://www.aepd.es" rel="noopener" target="_blank">l’Agencia Española de Protección de Datos</a>
    (AEPD).
  </p>

  <h2>8. Canvis en aquesta política</h2>
  <p>
    Aquesta política canviarà quan canviï el servei, per exemple quan funcions noves guardin dades de maneres noves. La
    data de dalt indica la versió més recent.
  </p>
</template>
