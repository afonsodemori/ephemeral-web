<script setup lang="ts">
  // The Privacy Policy in Spanish: a translation, the English version binds (docs/specs/i18n.md, Legal pages).
  // Same sections and `legal` values as app/legal/en-US/Privacy.vue.
  const country = legalCountry('es-ES');
</script>

<template>
  <p>
    Esta política explica qué datos personales guarda Ephemeral, por qué y durante cuánto tiempo. También explica tus
    derechos según el Reglamento General de Protección de Datos (RGPD) y la normativa española de protección de datos.
  </p>

  <h2>1. Responsable del tratamiento</h2>
  <p>
    El responsable del tratamiento es {{ legal.operator }}, una persona física residente en {{ country }}. Para
    cualquier cuestión sobre tus datos, escribe a
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    y recibirás una respuesta en el plazo de un mes.
  </p>

  <h2>2. Qué datos se guardan</h2>
  <ul>
    <li>
      <strong>Tu cuenta:</strong>
      el identificador que Google asigna a tu cuenta de Google (un número, no tu dirección de correo electrónico) y un
      número de cuenta aleatorio que Ephemeral crea para ti y muestra en el menú de tu cuenta. También cuándo iniciaste
      sesión por primera y por última vez, y si tu cuenta está bloqueada.
    </li>
    <li>
      <strong>Lo que creas:</strong>
      las URL que acortas y el contenido de tus textos, cada uno con su clave corta, la cuenta que lo creó, y cuándo se
      creó, cuándo caduca y cuándo se eliminó. Si proteges un elemento con contraseña, se guarda un hash unidireccional
      de la contraseña, nunca la contraseña en sí. Los elementos protegidos no están cifrados: la contraseña solo
      controla quién puede abrirlos.
    </li>
    <li>
      <strong>Denuncias de abuso:</strong>
      la clave denunciada, el motivo y los detalles, y una dirección de correo electrónico si quien denuncia decide
      facilitarla. Las denuncias no guardan direcciones IP ni requieren una cuenta. Para limitar el abuso del formulario
      de denuncia, la dirección IP de quien lo envía se mantiene en memoria durante un máximo de una hora y nunca se
      escribe en disco.
    </li>
    <li>
      <strong>Registros del servidor:</strong>
      el servidor web registra cada solicitud, incluida tu dirección IP (la dirección desde la que se conecta tu
      dispositivo), la dirección solicitada y el agente de usuario del navegador.
    </li>
  </ul>
  <p>
    Cuando inicias sesión, Google envía a Ephemeral el identificador de tu cuenta de Google, tu nombre y la dirección de
    tu foto de perfil. Tu nombre no se guarda. La dirección de tu foto solo se guarda en tu cookie de sesión, para
    mostrar la foto en la cabecera, y tu navegador carga la foto desde Google. Ephemeral no solicita ni recibe tu
    dirección de correo electrónico, y no puede acceder a nada más de tu cuenta de Google.
  </p>

  <h2>3. Para qué y con qué base jurídica</h2>
  <ul>
    <li>
      Tu cuenta y lo que creas son necesarios para prestar el servicio en el que te registraste: ejecución de un
      contrato (art. 6.1.b RGPD).
    </li>
    <li>
      Las denuncias de abuso, los bloqueos y los registros del servidor protegen a los usuarios y al servicio frente al
      phishing, el malware y otros abusos: interés legítimo (art. 6.1.f RGPD).
    </li>
  </ul>

  <h2>4. Cuánto tiempo se guardan</h2>
  <ul>
    <li>
      <strong>Enlaces y textos:</strong>
      se guardan hasta que caducan o los eliminas. Eliges la caducidad al crear un elemento, como máximo dentro de
      {{ legal.maxExpiryDays }} días, y se muestra en tu panel. En la hora siguiente a la caducidad se borran la URL o
      el texto, el hash de la contraseña y la cuenta que lo creó. Solo se conservan la clave corta y sus fechas, para
      que la clave nunca se asigne a otra persona. Si eliminas un elemento tú mismo, se borra en el acto.
    </li>
    <li>
      <strong>Tu cuenta:</strong>
      hasta que solicites su eliminación.
    </li>
    <li>
      <strong>Denuncias de abuso:</strong>
      {{ legal.reportRetentionDays }} días.
    </li>
    <li>
      <strong>Registros del servidor:</strong>
      como máximo {{ legal.logRetentionDays }} días.
    </li>
    <li>
      <strong>Copias de seguridad:</strong>
      se hacen copias de seguridad de la base de datos, que se conservan como máximo
      {{ legal.backupRetentionDays }} días. Los datos borrados o eliminados pueden permanecer en una copia de seguridad
      hasta que esa copia se elimine.
    </li>
  </ul>

  <h2>5. Cookies</h2>
  <p>
    Ephemeral solo usa cookies estrictamente necesarias, por lo que no pide consentimiento. Una cookie de sesión
    mantiene tu sesión iniciada y dura hasta que cierras la sesión o el navegador. Contiene tu número de cuenta y la
    dirección de tu foto de perfil. Mientras inicias sesión, una segunda cookie protege el inicio de sesión con Google
    frente a falsificaciones, y caduca a los 10 minutos. Una tercera cookie, llamada lang, recuerda durante un año el
    idioma que elegiste en el pie de página. Solo se crea cuando eliges uno. Si no, el sitio sigue el idioma de tu
    navegador. No hay analítica, publicidad ni seguimiento.
  </p>

  <h2>6. Quién más trata tus datos</h2>
  <ul>
    <li>
      <strong>Oracle Cloud</strong>
      aloja los servidores y la base de datos, en Madrid (España).
    </li>
    <li>
      <strong>Google</strong>
      gestiona el inicio de sesión y sirve tu foto de perfil. Su propia política de privacidad se aplica a tu cuenta de
      Google.
    </li>
    <li>
      <strong>Resend</strong>
      entrega el correo electrónico que avisa al operador de una nueva denuncia de abuso. Ese correo contiene la
      denuncia.
    </li>
    <li>
      <strong>Cloudflare</strong>
      protege el acceso al entorno de pruebas, que solo usa el operador.
    </li>
  </ul>
  <p>Tus datos no se venden ni se comparten con fines publicitarios.</p>

  <h2>7. Tus derechos</h2>
  <p>
    Puedes solicitar el acceso a tus datos, así como su rectificación, supresión o exportación. También puedes oponerte
    a su tratamiento o solicitar su limitación. Puedes eliminar tus enlaces y textos tú mismo desde tu panel. Para
    eliminar tu cuenta, o para cualquier otra solicitud, escribe a
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    e incluye tu número de cuenta, que aparece en el menú de tu cuenta. Puede que se te pida demostrar que la cuenta es
    tuya, para que nadie pueda actuar sobre los datos de otra persona.
  </p>
  <p>
    Si crees que tus datos se tratan de forma ilícita, puedes presentar una reclamación ante una autoridad de protección
    de datos. En España es la
    <a href="https://www.aepd.es" rel="noopener" target="_blank">Agencia Española de Protección de Datos</a>
    (AEPD).
  </p>

  <h2>8. Cambios en esta política</h2>
  <p>
    Esta política cambiará cuando cambie el servicio, por ejemplo cuando nuevas funciones guarden datos de nuevas
    formas. La fecha de arriba indica la versión más reciente.
  </p>
</template>
