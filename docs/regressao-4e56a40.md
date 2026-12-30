# Regressões da revisão de `4e56a40`

Base comum às nove falhas na `main` — `4e56a40119d0d4dd8fc5b6e8f6431d088b7f5773`. Os cenários entraram na suíte antes das correções. As comparações usam bancos SQLite temporários, contas sintéticas, serviços locais e simulações de implantação. As inconsistências R1 a R7 foram introduzidas deliberadamente em cópias de teste. Nenhum banco de produção foi acessado.

## Evidência por falha

V, P e B identificam os comandos abaixo. Nos casos de restauração, o erro de asserção na base foi `expected [Function verify] to throw an error`. A cópia com a alteração indicada passou pela verificação apesar de a mutação afetar exatamente uma linha. O teste desfaz cada alteração e confere novamente o inventário válido `a1-j8-p3`.

| Prioridade e caso | Teste permanente, comando e entrada | Observado em `4e56a40` | Esperado e confirmado após a correção |
|---|---|---|---|
| Alta · R5 | [QA-R5, V](../apps/api/test/backup.test.ts) e [QA-R5, P](../e2e/regressao-fd0af31.spec.ts). Resultado provisório vazio ou sem composição ou goleiros. | Cópia aceita. O botão da outra partida desapareceu. A asserção `toBeEnabled` não encontrou o registro nº 1. | A restauração rejeita o resultado inválido na partida nº 3. A gestão desabilita somente a linha inválida e mantém o acesso ao jogo válido. Preparações com placar ainda incompleto continuam válidas. |
| Alta · R3 | [QA-R3, V](../apps/api/test/backup.test.ts) e [QA-R3, P](../e2e/regressao-fd0af31.spec.ts). Retirar os pesos, uma referência do gol, o limite provisório ou o próprio modelo, ou zerar a escala de expectativa. | Cópia aceita. A asserção `toContainText` não encontrou o placar 0 × 0 na página pública sem os pesos. | O verificador identifica o modelo inválido na partida nº 1. Se a resposta vier sem pesos, o site conserva o placar e sinaliza que os parâmetros estão indisponíveis. |
| Alta · R7 | [QA-R7, V](../apps/api/test/backup.test.ts). Mudar a única finalizada para cancelada ou preparação sem remover avaliações, ou zerar as participações do cadastro. | As avaliações residuais e a divergência do cadastro passaram na verificação. | Apenas partidas finalizadas admitem avaliações. A contagem do cadastro coincide com a recontagem por jogador, inclusive quando não há atuações. O cancelamento regular conserva o resultado recuperável. |
| Alta · D1 | [backup-query, B](../deploy/test/activation.sh). Parar o agendamento ativo e simular erro na primeira consulta de estado do serviço de backup. | O teste esperava `stop timer → query failed → start timer` e recebeu `stop timer → query failed`. Saída 1. | A ativação falha e retoma o agendamento. Os controles `backup-disabled`, `backup-copy` e `backup-ready` conferem timer antes inativo, retomada da API e do timer após falha na cópia e transição para a ativação em caso de sucesso. |
| Média · R1 | [QA-R1, V](../apps/api/test/backup.test.ts). Usar uma temporada 2028 existente num jogo de 2027 ou gravar 29/02/2027. | As duas cópias foram aceitas com chaves estrangeiras válidas. | Data impossível ou ano divergente bloqueiam a restauração e identificam a partida nº 1. |
| Média · R2 | [QA-R2, V](../apps/api/test/backup.test.ts). Usar totais negativos, jogador do outro lado, contador repetido, assistência do próprio autor ou 201 gols. | O verificador aceitou os sete casos. | Rejeição por placar inválido na partida nº 2. A preparação ainda pode guardar os lançamentos válidos da escalação salva. |
| Média · R4 | [QA-R4, V](../apps/api/test/backup.test.ts). Excluir `appearances`, saltar para duas participações na estreia ou informar uma fração. | As três avaliações passaram, permitindo que o indicador provisório divergisse do cadastro. | A sequência inteira precisa começar em um e avançar uma vez por atuação em ordem de data e ID. O erro aponta a partida nº 1. |
| Média · R6 | [QA-R6, V](../apps/api/test/backup.test.ts). Trocar os atletas nº 1 e nº 5 somente no plano confirmado ou alterar a data da última divulgação. | Plano e publicação passaram isoladamente, apesar de divergirem. | Compara composição e data da confirmação com a última publicação da partida nº 2. Aceita primeira publicação diferente, preparação posterior e versão 1.0.0. |
| Média · H1 | [QA-H1, V](../apps/api/test/management.test.ts), [QA-H1, P](../e2e/regressao-fd0af31.spec.ts) e [QA-H1, V para a referência salva](../apps/api/test/backup.test.ts). Recuperar atuação parcial de 30 minutos, atribuir um gol provisório ao nº 5 e desfazer após salvar. | A asserção `not.toThrow` recebeu “Preserve os gols atribuídos ao goleiro do período histórico.” No navegador, `toBeEnabled` recebeu um seletor desabilitado. Uma referência de gols em formato de objeto também passou pela verificação. | A gestão e o serviço permitem reverter a nova atribuição após preparação, confirmação e novo cancelamento. Os gols anteriormente atribuídos continuam protegidos. A cópia rejeita a referência malformada. |

A referência de H1 fica no JSON de escalações históricas, sem migração de tabela. Uma lista vazia representa zero gols protegidos. Nas recuperações antigas sem essa lista, preservamos a quantidade que já estava gravada, pois não há informação suficiente para distinguir uma edição anterior da atribuição original. Remarcar com limpeza descarta a referência.

## Comandos e comparação

**V** · Vitest com os três controles históricos.

```sh
pnpm exec vitest run apps/api/test/backup.test.ts apps/api/test/management.test.ts -t 'QA-|preserva a divulgação 1.0.0|protege o período e o gol' --reporter=verbose --hideSkippedTests
```

A primeira execução das três falhas de restauração prioritárias usou `pnpm exec vitest run apps/api/test/backup.test.ts -t 'QA-R[537]' --reporter=verbose --hideSkippedTests`. As três falharam na base e passaram após a correção. Os demais cenários de API também foram executados na base. Depois de ampliar os controles, repetimos V em uma extração isolada com `git archive 4e56a40`, sobrepondo apenas os dois arquivos de teste e usando `--root` com as dependências locais. A versão final dos testes produziu **11 falhas e 3 controles aprovados** na base e **14 aprovações** na implementação corrigida.

**P** · Playwright com o build de cada revisão.

```sh
pnpm build
pnpm exec playwright test e2e/regressao-fd0af31.spec.ts -g 'QA-' --project=desktop
```

As três asserções falharam no desktop antes da mudança e passaram na repetição do comando P após a correção. A suíte completa também executa os mesmos cenários em celular emulado.

**B** · Git Bash com serviços simulados.

```sh
bash deploy/test/activation.sh
```

O teste D1 falhou antes da correção. Após ampliar os controles, extraímos `deploy/activate-release.sh` com `git archive 4e56a40` em diretório temporário e copiamos apenas o novo teste de ativação para a mesma estrutura. O comando B voltou a falhar na asserção de retomada, com saída 1. Na versão corrigida os nove cenários passaram, com saída 0.

## Verificação local

Windows, Node.js 24.22.3, pnpm 11.25.0, Chromium, Git Bash e PowerShell. Usamos `pnpm_config_verify_deps_before_run=false` para manter as dependências locais, `IDG_E2E_PORT_OFFSET=16000` e um caminho SQLite temporário novo em `DATABASE_PATH`.

```sh
pnpm db:migrate
pnpm check
bash deploy/test/publication-retry.sh
bash deploy/test/manifest.sh
pwsh -NoProfile -File deploy/test/manifest.ps1
bash deploy/test/activation.sh
for script in deploy/*.sh; do bash -n "$script" || exit 1; done
```

- Migração, ESLint, TypeScript e builds da API e das duas interfaces aprovados.
- **143 testes Vitest** em oito arquivos e **34 testes Playwright** em desktop e celular emulado aprovados.
- Os quatro testes de publicação e a sintaxe dos scripts Bash passaram.
- Pacote local Windows em destino temporário com `pnpm --filter @idg/api deploy --prod --legacy --config.hoist=false --offline`. O verificador `node scripts/verify-api-artifact.mjs` conferiu 254 links internos. A migração e os comandos `backup` e `verify` do pacote passaram com inventário `a0-j0-p0`.

**Publicação bloqueada.** Não houve envio de código, implantação nem validação remota. O pacote local não comprova o build Linux x86-64. A publicação depende do CI verde no commit dos artefatos e da conferência do manifesto correspondente, conforme [AGENTS.md](../AGENTS.md) e [ci.yml](../.github/workflows/ci.yml).
