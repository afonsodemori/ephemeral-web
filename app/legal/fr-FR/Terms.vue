<script setup lang="ts">
  // The Terms of Use in French: a translation, the English version binds (docs/specs/i18n.md, Legal pages).
  // Same sections and `legal` values as app/legal/en-US/Terms.vue.
  const country = legalCountry('fr-FR');
</script>

<template>
  <p>
    Ces conditions s’appliquent lorsque vous utilisez Ephemeral. En vous connectant, vous les acceptez. La
    <NuxtLink to="/privacy">Politique de confidentialité</NuxtLink>
    explique quelles données le service conserve à votre sujet.
  </p>

  <h2>1. Le service</h2>
  <p>
    Ephemeral vous permet de raccourcir un lien ou de partager un texte grâce à une URL courte. Il est exploité par
    {{ legal.operator }}, une personne physique résidant en {{ country }}. C’est un service gratuit, fourni en l’état.
  </p>

  <h2>2. Votre compte</h2>
  <p>
    Vous vous connectez avec votre compte Google. Tout le monde peut ouvrir un lien court ou un texte, mais seuls les
    utilisateurs connectés peuvent en créer. Vous êtes responsable de ce que vous créez avec votre compte. Vous devez
    avoir au moins 14 ans pour vous connecter.
  </p>

  <h2>3. Utilisation acceptable</h2>
  <p>N’utilisez pas Ephemeral pour créer ou partager&nbsp;:</p>
  <ul>
    <li>de l’hameçonnage, des arnaques ou des liens qui usurpent l’identité de quelqu’un&nbsp;;</li>
    <li>des logiciels malveillants, ou des liens vers ceux-ci&nbsp;;</li>
    <li>du spam&nbsp;;</li>
    <li>des contenus illégaux&nbsp;;</li>
    <li>du harcèlement, des menaces ou de la haine visant des personnes&nbsp;;</li>
    <li>des contenus qui portent atteinte au droit d’auteur ou à d’autres droits de tiers.</li>
  </ul>
  <p>
    N’essayez pas de perturber le service, de contourner ses limites ou d’accéder aux données d’autres utilisateurs.
    Pour signaler un contenu qui enfreint ces règles, utilisez le
    <NuxtLink to="/report">formulaire de signalement</NuxtLink>
    ou écrivez à
    <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    en indiquant l’URL courte et le motif.
  </p>

  <h2>4. Le contenu expire</h2>
  <p>
    Chaque lien et chaque texte que vous créez a une date d’expiration, que vous choisissez à sa création, au plus tard
    dans {{ legal.maxExpiryDays }} jours. Ensuite, son URL courte cesse de fonctionner et son contenu est supprimé. Le
    contenu peut aussi être retiré ou désactivé plus tôt&nbsp;: par vous, depuis votre tableau de bord, ou par
    l’opérateur, par exemple après un signalement d’abus. N’utilisez pas Ephemeral pour stocker quoi que ce soit que
    vous devez conserver.
  </p>
  <p>
    Vous pouvez protéger un lien ou un texte par un mot de passe. Un mot de passe limite qui peut l’ouvrir, mais le
    contenu n’est pas chiffré. Les mots de passe perdus ne peuvent pas être récupérés.
  </p>

  <h2>5. Désactivation de contenus et de comptes</h2>
  <p>
    L’opérateur peut désactiver des liens ou des textes, et bannir des comptes, qui enfreignent ces conditions ou
    mettent d’autres personnes en danger. Cela peut se produire sans préavis.
  </p>

  <h2>6. Absence de garantie, responsabilité limitée</h2>
  <p>
    Ephemeral est fourni gratuitement et sans aucune garantie. Il peut être indisponible, perdre des données ou
    s’arrêter à tout moment. Dans la mesure permise par la loi, l’opérateur n’est pas responsable des pertes ou dommages
    résultant de l’utilisation du service, ni des contenus créés par d’autres utilisateurs. Rien dans ces conditions ne
    limite les droits que vous confèrent les dispositions impératives de protection des consommateurs.
  </p>

  <h2>7. Droit applicable</h2>
  <p>
    Ces conditions sont régies par le droit en vigueur en {{ country }}. Si vous êtes un consommateur, vous conservez
    aussi la protection des dispositions impératives du pays où vous résidez.
  </p>

  <h2>8. Modification de ces conditions</h2>
  <p>
    Ces conditions peuvent changer, par exemple lorsque le service gagne de nouvelles fonctionnalités. La date en haut
    de la page indique la dernière version. Si vous continuez à utiliser Ephemeral après une modification, les nouvelles
    conditions s’appliquent.
  </p>

  <h2>9. Contact</h2>
  <ul>
    <li>
      Signalements d’abus&nbsp;:
      <NuxtLink to="/report">formulaire de signalement</NuxtLink>
      ou
      <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    </li>
    <li>
      Vos données et votre vie privée&nbsp;:
      <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    </li>
  </ul>
</template>
