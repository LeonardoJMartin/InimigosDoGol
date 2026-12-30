# Regressões da revisão de `fd0af31`

A base das sete reproduções foi `fd0af31859511b0fc3cc89b5544e7ef256f58bf3` na `main`. Os testes foram escritos e executados antes de mudar o código da aplicação. Os mesmos casos foram executados depois das correções. Os bancos e as contas de teste são descartáveis. Nenhuma gravação foi feita em produção.

## Comparação por falha

As letras V e P remetem aos comandos completos abaixo. Cada linha descreve o teste permanente, a entrada, a asserção observada na revisão anterior e o resultado esperado, confirmado na versão corrigida.

| Falha | Teste, comando e entrada | Falha em `fd0af31` | Resultado corrigido |
|---|---|---|---|
| R1 | [R1, V](../apps/api/test/backup.test.ts) · substituir a escalação confirmada por `{}` ou remover um titular | As duas verificações aceitaram a cópia. O placar com a escalação vazia retornava HTTP 500. | Recusou as duas alterações com erro de escalação e número da partida. Aceitou uma preparação incompleta. |
| R2 | [R2, V](../apps/api/test/backup.test.ts) · apagar a última publicação, os jogadores da original, um jogador avaliado ou os pesos do modelo | As quatro verificações aceitaram a cópia. Com a última publicação igual a `{}`, a consulta da temporada retornava HTTP 500. | Recusou os quatro casos com erro de publicação. A lista de cada divulgação é conferida com os jogadores daquela divulgação. |
| R3 | [R3, V](../apps/api/test/backup.test.ts) · remover a força efetiva, retirar o total de A ou colocar força negativa no gol de B | As três verificações aceitaram a cópia. Sem força efetiva, a calibração falhava ao ler `A` de um valor nulo. | Rejeitou a força ausente, incompleta ou fora da faixa antes da abertura operacional. |
| R4 | [R4, V](../apps/api/test/backup.test.ts) · gravar rating final de 999,00, inicial de −1,00 ou final de 42,00 divergente do cadastro | As três verificações aceitaram a cópia. A API chegou a informar 999,00 na temporada e 56,53 no cadastro no diagnóstico com uma atuação. | Rejeitou os três casos. Confere a faixa de 0,00 a 100,00, a continuidade entre atuações e a última avaliação contra o cadastro, sem arredondamento. |
| I1 | [I1, P](../e2e/regressao-fd0af31.spec.ts) · entregar a primeira resposta vazia depois da gravação e da atualização das listas de jogadores e de partidas | Nas duas telas, `toHaveCount(1)` recebeu 0. O registro permanecia no servidor simulado. | As duas telas mantiveram um registro depois da resposta antiga. |
| I2 | [I2, P](../e2e/regressao-fd0af31.spec.ts) · exibir uma partida após alterar a preferência atual dos atletas para goleiro | O atleta 2 aparecia como goleiro em vez de ala e o 4 como goleiro em vez de linha. | A posição explícita do jogo prevaleceu. O atleta 2 manteve a preferência divulgada e o 4 recebeu “Linha” por falta de referência histórica. |
| I3 | [I3, V](../apps/api/test/management.test.ts) e [I3, P](../e2e/regressao-fd0af31.spec.ts) · mover o goleiro fixo de A para B e escolher “Jogou nos dois” | O seletor retornou `1` em vez de vazio. A prévia não lançou o erro de goleiro fixo que a finalização já lançava. | A gestão pediu outro goleiro e bloqueou a correção até a escolha. A prévia recusou o vínculo integral em dois times e preservou a atuação parcial histórica. |

Em R1–R4, o Vitest registrou `expected [Function verify] to throw an error` nas 12 alterações independentes. O controle com inventário `a1-j8-p3` passou em cada teste. No diagnóstico complementar com arquivos SQLite e inventário `a1-j10-p2`, a cópia íntegra passou na verificação, nas consultas de saúde, placar e temporada e na calibração. As quatro cópias corrompidas foram recusadas antes da abertura.

Em I3, a primeira tentativa de navegador encontrou dois seletores de goleiro. Essa tentativa foi descartada. O teste passou a identificar o rótulo que começa por “Goleiro” e foi repetido em ambas as versões. A divergência de valor foi observada antes da alteração da aplicação.

## Comandos focados

**V — API e restauração** em SQLite em memória.

```sh
pnpm exec vitest run apps/api/test/backup.test.ts apps/api/test/management.test.ts -t 'R[1-4] rejeita|I3 impede' --reporter=verbose --hideSkippedTests
```

Na base anterior, os cinco testes falharam nas asserções esperadas. Na versão corrigida, os cinco passaram.

**P — interface** no Chromium, com serviços locais e respostas controladas pelo Playwright. Executar o build da versão que está sendo testada antes do Playwright.

```sh
pnpm build
pnpm exec playwright test e2e/regressao-fd0af31.spec.ts --project desktop --workers 1
```

Na revisão anterior, os quatro testes falharam. Na versão corrigida, os quatro passaram. A suíte completa também os executou em celular emulado.

### Controle de compatibilidade da restauração

O modelo 1.0.0 admitia seis jogadores de um lado e quatro do outro no formato 4 × 4. O limite de um jogador de diferença foi introduzido em `6654140`. A primeira implementação da validação de cópias recusou essa divulgação antiga com “Distribua o rodízio com diferença máxima de um jogador”. A correção preserva a regra da versão publicada. Novas confirmações seguem os limites atuais.

```sh
pnpm exec vitest run apps/api/test/backup.test.ts -t 'preserva a divulgação 1.0.0' --reporter=verbose --hideSkippedTests
```

Repetimos a comparação com esse controle em uma cópia isolada de `fd0af31`, extraída com `git archive`, sobrepondo apenas os testes de backup e gestão. O Vitest usou `--root` apontando para a cópia e as dependências locais do projeto. A base registrou cinco falhas e um controle aprovado. Na versão corrigida, os seis passaram.

```sh
pnpm exec vitest run apps/api/test/backup.test.ts apps/api/test/management.test.ts -t 'R[1-4] rejeita|I3 impede|preserva a divulgação 1.0.0' --reporter=verbose --hideSkippedTests
```

## Suíte final e publicação

Ambiente local Windows, Node.js 24.22.3, pnpm 11.25.0, Git Bash, PowerShell e Chromium. Usamos as dependências já instaladas, com a verificação automática de reinstalação do pnpm desativada para esta execução. O comando de migração recebeu um caminho SQLite temporário novo.

```sh
pnpm db:migrate
pnpm check
bash deploy/test/publication-retry.sh
bash deploy/test/manifest.sh
pwsh -NoProfile -File deploy/test/manifest.ps1
bash deploy/test/activation.sh
for script in deploy/*.sh; do bash -n "$script" || exit 1; done
```

- Migração, ESLint, TypeScript, builds da API e das duas interfaces aprovados.
- Vitest com 132 testes aprovados em oito arquivos. Playwright com 28 testes aprovados em desktop e celular emulado.
- Os quatro testes de publicação do [CI](../.github/workflows/ci.yml) e a sintaxe dos scripts Bash passaram. Os erros de ativação simulados verificaram o retorno à versão anterior.
- No pacote local Windows, `pnpm --filter @idg/api deploy --prod --legacy --config.hoist=false --offline` com destino novo e `node scripts/verify-api-artifact.mjs` validaram 254 links internos. O pacote migrou um banco temporário, gerou o backup e verificou a cópia com inventário `a0-j0-p0`.

**Publicação bloqueada.** A execução local não gera o artefato Linux x86-64 do CI. A publicação exige o CI verde no commit dos artefatos e a conferência do manifesto da mesma execução, conforme [AGENTS.md](../AGENTS.md). Nenhuma publicação foi feita.
