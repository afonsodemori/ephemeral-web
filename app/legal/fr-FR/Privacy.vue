<script setup lang="ts">
  // The Privacy Policy in French: a translation, the English version binds (docs/specs/i18n.md, Legal pages).
  // Same sections and `legal` values as app/legal/en-US/Privacy.vue.
  const country = legalCountry('fr-FR');
</script>

<template>
  <p>
    Cette politique explique quelles données personnelles Ephemeral conserve, pourquoi et pendant combien de temps. Elle
    explique aussi vos droits au titre du Règlement général sur la protection des données (RGPD) et du droit espagnol de
    la protection des données.
  </p>

  <h2>1. Responsable du traitement</h2>
  <p>
    Le responsable du traitement est {{ legal.operator }}, une personne physique résidant en {{ country }}. Pour toute
    question concernant vos données, écrivez à
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    et vous recevrez une réponse dans un délai d’un mois.
  </p>

  <h2>2. Données conservées</h2>
  <ul>
    <li>
      <strong>Votre compte&nbsp;:</strong>
      l’identifiant que Google attribue à votre compte Google (un numéro, pas votre adresse e-mail) et un numéro de
      compte aléatoire qu’Ephemeral crée pour vous et affiche dans le menu de votre compte. Également la date de votre
      première et de votre dernière connexion, et le fait que votre compte soit banni ou non.
    </li>
    <li>
      <strong>Ce que vous créez&nbsp;:</strong>
      les URL que vous raccourcissez et le contenu de vos textes, chacun avec sa clé courte, le compte qui l’a créé, et
      ses dates de création, d’expiration et de suppression. Si vous protégez un élément par un mot de passe, une
      empreinte (hash) à sens unique du mot de passe est conservée, jamais le mot de passe lui-même. Les éléments
      protégés ne sont pas chiffrés&nbsp;: le mot de passe contrôle seulement qui peut les ouvrir.
    </li>
    <li>
      <strong>Signalements d’abus&nbsp;:</strong>
      la clé signalée, le motif et les détails, et une adresse e-mail si l’auteur du signalement choisit d’en donner
      une. Les signalements ne conservent pas d’adresse IP et ne nécessitent pas de compte. Pour limiter les abus du
      formulaire de signalement, l’adresse IP de l’expéditeur est gardée en mémoire pendant une heure au plus et n’est
      jamais écrite sur disque.
    </li>
    <li>
      <strong>Journaux du serveur&nbsp;:</strong>
      le serveur web journalise chaque requête, y compris votre adresse IP (l’adresse depuis laquelle votre appareil se
      connecte), l’adresse demandée et l’agent utilisateur du navigateur.
    </li>
  </ul>
  <p>
    Lorsque vous vous connectez, Google envoie à Ephemeral l’identifiant de votre compte Google, votre nom et l’adresse
    de votre photo de profil. Votre nom n’est pas conservé. L’adresse de votre photo n’est conservée que dans votre
    cookie de session, pour afficher la photo dans l’en-tête, et votre navigateur charge la photo depuis Google.
    Ephemeral ne demande ni ne reçoit votre adresse e-mail, et ne peut accéder à rien d’autre dans votre compte Google.
  </p>

  <h2>3. Finalités et base légale</h2>
  <ul>
    <li>
      Votre compte et ce que vous créez sont nécessaires pour fournir le service auquel vous vous êtes inscrit&nbsp;:
      exécution d’un contrat (art. 6, paragraphe 1, point b), du RGPD).
    </li>
    <li>
      Les signalements d’abus, les bannissements et les journaux du serveur protègent les utilisateurs et le service
      contre l’hameçonnage, les logiciels malveillants et les autres abus&nbsp;: intérêt légitime (art. 6, paragraphe 1,
      point f), du RGPD).
    </li>
  </ul>

  <h2>4. Durée de conservation</h2>
  <ul>
    <li>
      <strong>Liens et textes&nbsp;:</strong>
      conservés jusqu’à leur expiration ou jusqu’à ce que vous les supprimiez. Vous choisissez l’expiration lorsque vous
      créez un élément, au plus tard dans {{ legal.maxExpiryDays }} jours, et elle est affichée dans votre tableau de
      bord. Dans l’heure qui suit l’expiration, l’URL ou le texte, l’empreinte du mot de passe et le compte qui l’a créé
      sont effacés. Seules la clé courte et ses dates sont conservées, afin que la clé ne soit jamais attribuée à
      quelqu’un d’autre. Si vous supprimez vous-même un élément, il est effacé immédiatement.
    </li>
    <li>
      <strong>Votre compte&nbsp;:</strong>
      jusqu’à ce que vous demandiez sa suppression.
    </li>
    <li>
      <strong>Signalements d’abus&nbsp;:</strong>
      {{ legal.reportRetentionDays }} jours.
    </li>
    <li>
      <strong>Journaux du serveur&nbsp;:</strong>
      {{ legal.logRetentionDays }} jours au maximum.
    </li>
    <li>
      <strong>Sauvegardes&nbsp;:</strong>
      la base de données est sauvegardée et les sauvegardes sont conservées {{ legal.backupRetentionDays }} jours au
      maximum. Des données effacées ou supprimées peuvent rester dans une sauvegarde jusqu’à la suppression de celle-ci.
    </li>
  </ul>

  <h2>5. Cookies</h2>
  <p>
    Ephemeral n’utilise que des cookies strictement nécessaires&nbsp;: il ne demande donc pas de consentement. Un cookie
    de session maintient votre connexion jusqu’à ce que vous vous déconnectiez ou fermiez votre navigateur. Il contient
    votre numéro de compte et l’adresse de votre photo de profil. Pendant la connexion, un deuxième cookie protège la
    connexion Google contre la falsification, et expire au bout de 10 minutes. Un troisième cookie, nommé lang, retient
    pendant un an la langue que vous avez choisie dans le pied de page. Il n’est créé que lorsque vous en choisissez
    une. Sinon, le site suit la langue de votre navigateur. Il n’y a ni mesure d’audience, ni publicité, ni pistage.
  </p>

  <h2>6. Qui d’autre traite vos données</h2>
  <ul>
    <li>
      <strong>Oracle Cloud</strong>
      héberge les serveurs et la base de données, à Madrid, en Espagne.
    </li>
    <li>
      <strong>Google</strong>
      gère la connexion et fournit votre photo de profil. Sa propre politique de confidentialité s’applique à votre
      compte Google.
    </li>
    <li>
      <strong>Resend</strong>
      achemine l’e-mail qui informe l’opérateur d’un nouveau signalement d’abus. Cet e-mail contient le signalement.
    </li>
    <li>
      <strong>Cloudflare</strong>
      protège l’accès à l’environnement de préproduction, que seul l’opérateur utilise.
    </li>
  </ul>
  <p>Vos données ne sont ni vendues ni partagées à des fins publicitaires.</p>

  <h2>7. Vos droits</h2>
  <p>
    Vous pouvez demander l’accès à vos données, ainsi que leur rectification, leur effacement ou leur exportation. Vous
    pouvez aussi vous opposer à leur utilisation ou en demander la limitation. Vous pouvez supprimer vous-même vos liens
    et vos textes depuis votre tableau de bord. Pour supprimer votre compte, ou pour toute autre demande, écrivez à
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    en indiquant votre numéro de compte, affiché dans le menu de votre compte. Il pourra vous être demandé de prouver
    que le compte vous appartient, afin que personne ne puisse agir sur les données d’autrui.
  </p>
  <p>
    Si vous estimez que vos données sont traitées de manière illicite, vous pouvez introduire une réclamation auprès
    d’une autorité de protection des données. En Espagne, il s’agit de
    <a href="https://www.aepd.es" rel="noopener" target="_blank">l’Agencia Española de Protección de Datos</a>
    (AEPD).
  </p>

  <h2>8. Modifications de cette politique</h2>
  <p>
    Cette politique changera lorsque le service évoluera, par exemple lorsque de nouvelles fonctionnalités conserveront
    des données d’une nouvelle manière. La date en haut de la page indique la dernière version.
  </p>
</template>
