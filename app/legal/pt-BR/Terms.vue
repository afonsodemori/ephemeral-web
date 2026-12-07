<script setup lang="ts">
  // The Terms of Use in Brazilian Portuguese: a translation, the English version binds (docs/specs/i18n.md,
  // Legal pages). Same sections and `legal` values as app/legal/en-US/Terms.vue.
  const country = legalCountry('pt-BR');
</script>

<template>
  <p>
    Estes termos se aplicam quando você usa o Ephemeral. Ao entrar, você concorda com eles. A
    <NuxtLink to="/privacy">Política de Privacidade</NuxtLink>
    explica quais dados o serviço guarda sobre você.
  </p>

  <h2>1. O serviço</h2>
  <p>
    O Ephemeral permite encurtar um link ou compartilhar um texto por meio de uma URL curta. Ele é operado por
    {{ legal.operator }}, pessoa física residente na {{ country }}. É um serviço gratuito, oferecido no estado em que se
    encontra.
  </p>

  <h2>2. Sua conta</h2>
  <p>
    Você entra com sua conta do Google. Qualquer pessoa pode abrir um link curto ou um texto, mas só usuários conectados
    podem criá-los. Você é responsável pelo que cria com sua conta. Você precisa ter pelo menos 14 anos para entrar.
  </p>

  <h2>3. Uso aceitável</h2>
  <p>Não use o Ephemeral para criar ou compartilhar:</p>
  <ul>
    <li>phishing, golpes ou links que se passam por outra pessoa;</li>
    <li>malware, ou links para ele;</li>
    <li>spam;</li>
    <li>conteúdo ilegal;</li>
    <li>assédio, ameaças ou ódio dirigidos a pessoas;</li>
    <li>conteúdo que viole direitos autorais ou outros direitos de terceiros.</li>
  </ul>
  <p>
    Não tente atrapalhar o serviço, contornar seus limites ou acessar dados de outros usuários. Para denunciar conteúdo
    que viola estas regras, use o
    <NuxtLink to="/report">formulário de denúncia</NuxtLink>
    ou escreva para
    <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    com a URL curta e o motivo.
  </p>

  <h2>4. O conteúdo expira</h2>
  <p>
    Todo link e todo texto que você cria tem uma data de expiração, que você escolhe ao criá-lo, no máximo daqui a
    {{ legal.maxExpiryDays }} dias. Depois disso, a URL curta para de funcionar e o conteúdo é apagado. O conteúdo
    também pode ser removido ou desativado antes: por você, no seu painel, ou pelo operador, por exemplo após uma
    denúncia de abuso. Não use o Ephemeral para guardar nada que você precise manter.
  </p>
  <p>
    Você pode proteger um link ou um texto com uma senha. A senha limita quem pode abri-lo, mas o conteúdo não é
    criptografado. Senhas perdidas não podem ser recuperadas.
  </p>

  <h2>5. Desativação de conteúdo e de contas</h2>
  <p>
    O operador pode desativar links ou textos, e banir contas, que violem estes termos ou coloquem outras pessoas em
    risco. Isso pode acontecer sem aviso prévio.
  </p>

  <h2>6. Sem garantia, responsabilidade limitada</h2>
  <p>
    O Ephemeral é oferecido gratuitamente e sem nenhuma garantia. Ele pode ficar indisponível, perder dados ou ser
    encerrado a qualquer momento. Na medida permitida pela lei, o operador não se responsabiliza por nenhuma perda ou
    dano decorrente do uso do serviço, nem por conteúdo criado por outros usuários. Nada nestes termos limita os
    direitos que você tem pelas normas obrigatórias de proteção ao consumidor.
  </p>

  <h2>7. Lei aplicável</h2>
  <p>
    Estes termos são regidos pelas leis da {{ country }}. Se você for consumidor, também mantém a proteção das normas
    obrigatórias do país onde mora.
  </p>

  <h2>8. Alterações destes termos</h2>
  <p>
    Estes termos podem mudar, por exemplo quando o serviço ganhar novos recursos. A data no topo mostra a versão mais
    recente. Se você continuar usando o Ephemeral depois de uma alteração, os novos termos se aplicam.
  </p>

  <h2>9. Contato</h2>
  <ul>
    <li>
      Denúncias de abuso:
      <NuxtLink to="/report">formulário de denúncia</NuxtLink>
      ou
      <a :href="`mailto:${legal.abuseEmail}`">{{ legal.abuseEmail }}</a>
    </li>
    <li>
      Seus dados e sua privacidade:
      <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    </li>
  </ul>
</template>
