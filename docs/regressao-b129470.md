# Sete regressões da revisão b129470

Em 30/12/2026, os testes foram acrescentados à revisão `b129470668a8995b47f14e9ac8020fa8ee2e5bd3` antes das correções. Os mesmos testes foram executados na versão corrigida. Foram usados SQLite descartável, Chromium local e serviços simulados no Bash.

## Comandos de reprodução

Execute os comandos na raiz com as dependências instaladas, usando o build de cada revisão para o Playwright. Para repetir a etapa anterior em outro checkout, leve apenas as alterações nos quatro arquivos de teste indicados abaixo para a base `b129470`.

```bash
# A
pnpm exec vitest run apps/api/test/backup.test.ts apps/api/test/management.test.ts -t B129 --reporter=verbose --hideSkippedTests
# B
pnpm build
pnpm exec playwright test e2e/navigation.spec.ts -g B129 --workers=3
# C
bash deploy/test/publication-retry.sh
```

## Evidência por falha

| Teste e comando | Entrada | Falha em b129470 | Resultado esperado e observado após a correção |
| --- | --- | --- | --- |
| [B129-R01](../apps/api/test/backup.test.ts) · A | Cancelar o único jogo e definir rating 999 em um inativo sem participação. Testar também nota negativa, texto e nota no gol acima de 100. | A verificação não lançou erro em nenhuma das quatro alterações. | Rejeitou os quatro casos antes de gerar uma estimativa anual inválida. O controle íntegro passou. |
| [B129-R02](../e2e/navigation.spec.ts) · B | Finalizar uma rodada com a consulta aberta. Repetir o menu Ranking, devolver o foco ao perfil e encerrar o placar na página de troféus. | O perfil manteve zero partidas em vez de uma. Faltaram as listas com o atleta no ranking e nos troféus. | As três páginas refletiram a finalização em computador e celular sem recarregar o navegador. |
| [B129-R03](../apps/api/test/management.test.ts) · A | Corrigir o nome dos times em jogo antigo com 30 minutos de aluguel e um gol atribuído. Cancelar, salvar em preparação e recuperar. | A correção lançou “Goleiro de aluguel atua a partida integral, sem revezamento.” | Corrigiu e recuperou com os mesmos períodos, autoria e avaliações. Rejeitou novo período e alteração de duração. |
| [B129-R04](../apps/api/test/backup.test.ts) · A | Inserir o ID 900 fora da seleção na escalação efetiva, participantes, contadores, atuações ou eventos da partida 3 em preparação. | O verificador aceitou as oito referências inválidas. | Rejeitou as oito variantes e aceitou os campos provisórios em branco da cópia íntegra. |
| [B129-R05](../apps/api/test/backup.test.ts) e [navegação](../e2e/navigation.spec.ts) · A e B | Gravar o nome como BLOB e simular a resposta binária junto a outro jogador. Testar também nome vazio, apelido binário, foto inválida e indicadores fora de 0 e 1. | Seis alterações aceitas. O link do atleta íntegro desapareceu com a tela em branco nos dois dispositivos. | O verificador recusou os seis casos. O site manteve o jogador íntegro e identificou o outro como Jogador #1. |
| [B129-R06](../apps/api/test/backup.test.ts) · A | No modelo 1.2.1, variar separadamente o peso de linha, partidas provisórias e minutos de referência ou retirar o peso de resultado. | As quatro alterações passaram na verificação do modelo. | Rejeitou os parâmetros divergentes da versão vigente. Conservou a leitura de versões anteriores e as variações de texto explicativo. |
| [B129-R07](../deploy/test/publication-retry.sh) · C | Verificar os ZIPs da primeira instalação, comparar o manifesto gravado e repetir a publicação. | A comparação falhou com “primeira instalação sem cópia idêntica do manifesto”. | Gravou o manifesto idêntico, aceitou repetição com a mesma execução e recusou uma execução diferente. |

O teste da API foi repetido com asserção explícita de ausência de exceção na correção histórica. No navegador, a verificação das listas foi delimitada ao ranking para excluir os controles de filtro. As duas versões foram avaliadas com as asserções finais.

## Validação completa local

Após `pnpm db:migrate` em banco descartável, `pnpm check` passou com lint, tipos, 162 testes Vitest, build e 62 testes Playwright. Os quatro comandos de publicação do [CI](../.github/workflows/ci.yml) passaram, assim como a verificação de sintaxe com `bash -n` dos scripts em `deploy/*.sh`.

```bash
bash deploy/test/publication-retry.sh
bash deploy/test/manifest.sh
pwsh -NoProfile -File deploy/test/manifest.ps1
bash deploy/test/activation.sh
```
