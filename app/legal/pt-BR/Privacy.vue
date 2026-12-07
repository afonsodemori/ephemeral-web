<script setup lang="ts">
  // The Privacy Policy in Brazilian Portuguese: a translation, the English version binds (docs/specs/i18n.md,
  // Legal pages). Same sections and `legal` values as app/legal/en-US/Privacy.vue.
  const country = legalCountry('pt-BR');
</script>

<template>
  <p>
    Esta política explica quais dados pessoais o Ephemeral guarda, por quê e por quanto tempo. Ela também explica seus
    direitos segundo o Regulamento Geral sobre a Proteção de Dados da União Europeia (RGPD) e a legislação espanhola de
    proteção de dados.
  </p>

  <h2>1. Quem é o responsável</h2>
  <p>
    O controlador dos dados é {{ legal.operator }}, pessoa física residente na {{ country }}. Para qualquer assunto
    sobre seus dados, escreva para
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    e você receberá uma resposta em até um mês.
  </p>

  <h2>2. Quais dados são guardados</h2>
  <ul>
    <li>
      <strong>Sua conta:</strong>
      o ID que o Google atribui à sua conta do Google (um número, não o seu endereço de e-mail) e um número de conta
      aleatório que o Ephemeral cria para você e mostra no menu da sua conta. Também quando você entrou pela primeira e
      pela última vez, e se a sua conta está banida.
    </li>
    <li>
      <strong>O que você cria:</strong>
      as URLs que você encurta e o conteúdo dos seus textos, cada um com sua chave curta, a conta que o criou, e quando
      foi criado, quando expira e quando foi excluído. Se você proteger um item com senha, é guardado um hash
      unidirecional da senha, nunca a senha em si. Itens protegidos não são criptografados: a senha só controla quem
      pode abri-los.
    </li>
    <li>
      <strong>Denúncias de abuso:</strong>
      a chave denunciada, o motivo e os detalhes, e um endereço de e-mail, se quem denuncia quiser informá-lo. As
      denúncias não guardam endereços IP e não exigem uma conta. Para limitar o abuso do formulário de denúncia, o
      endereço IP de quem envia fica na memória por até uma hora e nunca é gravado em disco.
    </li>
    <li>
      <strong>Logs do servidor:</strong>
      o servidor web registra cada requisição, incluindo seu endereço IP (o endereço de onde seu dispositivo se
      conecta), o endereço solicitado e o user agent do navegador.
    </li>
  </ul>
  <p>
    Quando você entra, o Google envia ao Ephemeral o ID da sua conta do Google, seu nome e o endereço da sua foto de
    perfil. Seu nome não é guardado. O endereço da sua foto fica guardado só no seu cookie de sessão, para mostrar a
    foto no cabeçalho, e seu navegador carrega a foto a partir do Google. O Ephemeral não pede nem recebe seu endereço
    de e-mail, e não tem acesso a mais nada na sua conta do Google.
  </p>

  <h2>3. Por quê, e com que base legal</h2>
  <ul>
    <li>
      Sua conta e o que você cria são necessários para prestar o serviço em que você se cadastrou: execução de contrato
      (art. 6(1)(b) do RGPD).
    </li>
    <li>
      Denúncias de abuso, banimentos e logs do servidor protegem os usuários e o serviço contra phishing, malware e
      outros abusos: interesse legítimo (art. 6(1)(f) do RGPD).
    </li>
  </ul>

  <h2>4. Por quanto tempo são guardados</h2>
  <ul>
    <li>
      <strong>Links e textos:</strong>
      guardados até expirarem ou até você excluí-los. Você escolhe a expiração ao criar um item, no máximo daqui a
      {{ legal.maxExpiryDays }} dias, e ela aparece no seu painel. Até uma hora depois da expiração, a URL ou o texto, o
      hash da senha e a conta que o criou são apagados. Ficam só a chave curta e suas datas, para que a chave nunca seja
      dada a outra pessoa. Se você mesmo excluir um item, ele é apagado na hora.
    </li>
    <li>
      <strong>Sua conta:</strong>
      até você pedir a exclusão dela.
    </li>
    <li>
      <strong>Denúncias de abuso:</strong>
      {{ legal.reportRetentionDays }} dias.
    </li>
    <li>
      <strong>Logs do servidor:</strong>
      no máximo {{ legal.logRetentionDays }} dias.
    </li>
    <li>
      <strong>Backups:</strong>
      o banco de dados tem backups, guardados por no máximo {{ legal.backupRetentionDays }} dias. Dados apagados ou
      excluídos podem continuar em um backup até que esse backup seja removido.
    </li>
  </ul>

  <h2>5. Cookies</h2>
  <p>
    O Ephemeral usa apenas cookies estritamente necessários, por isso não pede consentimento. Um cookie de sessão mantém
    você conectado e dura até você sair ou fechar o navegador. Ele contém seu número de conta e o endereço da sua foto
    de perfil. Enquanto você entra, um segundo cookie protege o login com o Google contra falsificação, e expira depois
    de 10 minutos. Um terceiro cookie, chamado lang, lembra por um ano o idioma que você escolheu no rodapé. Ele só é
    criado quando você escolhe um. Caso contrário, o site segue o idioma do seu navegador. Não há análises, anúncios nem
    rastreamento.
  </p>

  <h2>6. Quem mais trata seus dados</h2>
  <ul>
    <li>
      <strong>Oracle Cloud</strong>
      hospeda os servidores e o banco de dados, em Madri, na Espanha.
    </li>
    <li>
      <strong>Google</strong>
      cuida do login e serve sua foto de perfil. A política de privacidade do próprio Google se aplica à sua conta do
      Google.
    </li>
    <li>
      <strong>Resend</strong>
      entrega o e-mail que avisa o operador sobre uma nova denúncia de abuso. Esse e-mail contém a denúncia.
    </li>
    <li>
      <strong>Cloudflare</strong>
      protege o acesso ao ambiente de testes, que só o operador usa.
    </li>
  </ul>
  <p>Seus dados não são vendidos nem compartilhados para publicidade.</p>

  <h2>7. Seus direitos</h2>
  <p>
    Você pode pedir acesso aos seus dados, e que eles sejam corrigidos, apagados ou exportados. Também pode se opor ao
    uso deles ou pedir que ele seja restringido. Você mesmo pode excluir seus links e textos no seu painel. Para excluir
    sua conta, ou para qualquer outro pedido, escreva para
    <a :href="`mailto:${legal.privacyEmail}`">{{ legal.privacyEmail }}</a>
    e informe seu número de conta, que aparece no menu da sua conta. Pode ser pedido que você comprove que a conta é
    sua, para que ninguém possa agir sobre os dados de outra pessoa.
  </p>
  <p>
    Se você achar que seus dados são tratados de forma ilegal, pode reclamar a uma autoridade de proteção de dados. Na
    Espanha, ela é a
    <a href="https://www.aepd.es" rel="noopener" target="_blank">Agencia Española de Protección de Datos</a>
    (AEPD).
  </p>

  <h2>8. Alterações desta política</h2>
  <p>
    Esta política vai mudar quando o serviço mudar, por exemplo quando novos recursos guardarem dados de novas formas. A
    data no topo mostra a versão mais recente.
  </p>
</template>
