<script setup lang="ts">
  // The Terms of Use in Spanish: a translation, the English version binds (docs/specs/i18n.md, Legal pages).
  // Same sections and `legal` values as app/legal/en-US/Terms.vue.
  const country = legalCountry('es-ES');
</script>

<template>
  <p>
    Estos términos se aplican cuando usas Ephemeral. Al iniciar sesión, los aceptas. La
    <NuxtLink to="/privacy">Política de privacidad</NuxtLink>
    explica qué datos guarda el servicio sobre ti.
  </p>

  <h2>1. El servicio</h2>
  <p>
    Ephemeral te permite acortar un enlace o compartir un texto a través de una URL corta. Lo gestiona
    {{ legal.operator }}, una persona física residente en {{ country }}. Es un servicio gratuito, que se ofrece tal
    cual.
  </p>

  <h2>2. Tu cuenta</h2>
  <p>
    Inicias sesión con tu cuenta de Google. Cualquiera puede abrir un enlace corto o un texto, pero solo los usuarios
    que han iniciado sesión pueden crearlos. Eres responsable de lo que creas con tu cuenta. Debes tener al menos 14
    años para iniciar sesión.
  </p>

  <h2>3. Uso aceptable</h2>
  <p>No uses Ephemeral para crear ni compartir:</p>
  <ul>
    <li>phishing, estafas o enlaces que se hacen pasar por otra persona;</li>
    <li>malware, o enlaces a él;</li>
    <li>spam;</li>
    <li>contenido ilegal;</li>
    <li>acoso, amenazas u odio dirigidos contra personas;</li>
    <li>contenido que infrinja los derechos de autor u otros derechos de terceros.</li>
  </ul>
  <p>
    No intentes interrumpir el servicio, eludir sus límites ni acceder a los datos de otros usuarios. Para denunciar
    contenido que incumple estas normas, usa el
    <NuxtLink to="/report">formulario de denuncia</NuxtLink>
    o escribe a
    <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    con la URL corta y el motivo.
  </p>

  <h2>4. El contenido caduca</h2>
  <p>
    Cada enlace y cada texto que creas tiene una fecha de caducidad, que eliges al crearlo, como máximo dentro de
    {{ legal.maxExpiryDays }} días. Después, su URL corta deja de funcionar y su contenido se elimina. El contenido
    también puede retirarse o desactivarse antes: por ti, desde tu panel, o por el operador, por ejemplo tras una
    denuncia de abuso. No uses Ephemeral para guardar nada que necesites conservar.
  </p>
  <p>
    Puedes proteger un enlace o un texto con una contraseña. Una contraseña limita quién puede abrirlo, pero el
    contenido no está cifrado. Las contraseñas perdidas no se pueden recuperar.
  </p>

  <h2>5. Desactivación de contenido y cuentas</h2>
  <p>
    El operador puede desactivar enlaces o textos, y bloquear cuentas, que incumplan estos términos o pongan en riesgo a
    otras personas. Esto puede ocurrir sin previo aviso.
  </p>

  <h2>6. Sin garantía, responsabilidad limitada</h2>
  <p>
    Ephemeral se ofrece de forma gratuita y sin ninguna garantía. Puede no estar disponible, perder datos o dejar de
    funcionar en cualquier momento. En la medida en que la ley lo permita, el operador no es responsable de ninguna
    pérdida o daño derivados del uso del servicio, ni del contenido que creen otros usuarios. Nada en estos términos
    limita los derechos que te reconoce la normativa imperativa de protección de los consumidores.
  </p>

  <h2>7. Ley aplicable</h2>
  <p>
    Estos términos se rigen por la legislación de {{ country }}. Si eres consumidor, también conservas la protección de
    las normas imperativas del país en el que vives.
  </p>

  <h2>8. Cambios en estos términos</h2>
  <p>
    Estos términos pueden cambiar, por ejemplo cuando el servicio incorpore nuevas funciones. La fecha de arriba indica
    la versión más reciente. Si sigues usando Ephemeral después de un cambio, se aplican los nuevos términos.
  </p>

  <h2>9. Contacto</h2>
  <ul>
    <li>
      Denuncias de abuso:
      <NuxtLink to="/report">formulario de denuncia</NuxtLink>
      o
      <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    </li>
    <li>
      Tus datos y tu privacidad:
      <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    </li>
  </ul>
</template>
