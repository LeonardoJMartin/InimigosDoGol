# Nove correções sobre a revisão `33983f2`

Base anterior dos nove casos — `33983f2e3cdf05e96fd184853dcc2d9cabc15d45`. Antes de editar a implementação, ampliamos os três arquivos de teste da suíte normal e executamos os cenários abaixo nessa base. As falhas ocorreram nas asserções funcionais indicadas. Repetimos os mesmos testes, sem mudar as reproduções, após as correções. Usamos bancos SQLite descartáveis, Chromium local e serviços simulados.

## Evidência por falha

Os códigos V, P e B identificam os comandos da próxima seção. Os casos B a F simulam inconsistências em dados sintéticos. A verificação deve rejeitar esses registros sem alterar a cópia.

| Teste e comando | Entrada | Falha observada em `33983f2` | Resultado esperado e obtido na correção |
| --- | --- | --- | --- |
| R339-A · V | Partida confirmada na estrutura 0002. Verificar após cada migração de 0003 a 0012 antes de aplicar a 0013. | Dez asserções `not.toThrow` falharam com “Publicação inválida na partida #1.” A migração direta passou. | As dez verificações passaram sem escrever na coluna nula. A data divergente foi rejeitada. A 0013 recuperou a divulgação e o banco reabriu com inventário `a1-j8-p1`. Após a 0013, remover a última publicação voltou a ser rejeitado. |
| R339-B · V | Gravar total 99,00 no time A da última publicação ou no time B da primeira. Em outra cópia, mudar a diferença de 0,00 para 1,00. | As três asserções `toThrow` falharam. O total calculado era 47,50 para os dois lados. | As três cópias foram rejeitadas na partida 2. A verificação usa os pesos de cada publicação com tolerância numérica de `1e-12`. |
| R339-C · V | Gravar revisão −1 ou 1,5 no jogador 1. | O verificador aceitou os dois valores incompatíveis com o formulário. As duas asserções `toThrow` falharam. | As revisões foram rejeitadas com indicação do jogador. Cópias anteriores à coluna da 0008 passaram no caso A. |
| R339-D · V | Sem participação válida, alterar a estimativa do jogador 1 para 999,00, −1,00 ou texto. Variar o ano entre 2026, 2027,5 e 10000. | As seis asserções `toThrow` falharam. | As seis alterações foram rejeitadas. A partir da 0012, o ano deve ser inteiro de 2027 a 9999 e o rating deve estar entre 0,00 e 100,00. |
| R339-E · V | Finalizar com goleiro fixo e substituir a lista de atuações por `[]`, mantendo o goleiro no time. | `toThrow` falhou porque o verificador recriava a atuação omitida. O recálculo posterior usava a lista vazia. | A cópia foi rejeitada na partida 1. No controle íntegro, o formulário gerou a atuação de 60 minutos. Gravar outra partida manteve as avaliações e a segunda verificação passou. |
| R339-F · V | Após dez partidas, mudar somente a amostra datada do estreante 9 no jogo 11 para os IDs 5, 6, 7 e 8. | `toThrow` falhou. Todos os IDs existiam, mas o conjunto diferia da avaliação registrada. | O erro identificou partida 11 e jogador 9. Inverter apenas a ordem dos IDs passou. No controle, o recálculo manteve as avaliações e a verificação seguinte passou. |
| R339-G · P | Abrir Partidas sem resultados e disponibilizar uma finalização por 1 × 0. Revalidar por foco, pelo menu e ao sair do placar ao vivo. | Nos três caminhos e nos dois projetos, `toContainText` esperava “1 × 0” e não encontrou o placar em `#partida-1`. | As seis execuções exibiram o resultado sem recarregar o navegador. A chave de atualização usa a revisão da partida e não muda a cada gol. |
| R339-H · P | Em 320 px, com gols, assistências e gols contra, verificar as interseções e clicar quatro pixels para dentro da borda direita de aumentar gols. | Nos dois projetos, oito botões do primeiro time interceptaram algum vizinho. O pedido enviou `assists` com −1 em vez de `goals` com +1. | As duas execuções passaram sem interseções. Cada clique enviou uma única ação de gol +1 para o atleta 1. Em cartões estreitos os contadores editáveis ocupam linhas separadas. |
| R339-I · B | Simular a execução 41 ativa e solicitar a 42 para o mesmo SHA com pacotes diferentes e serviços saudáveis. | O publicador retornou sucesso e a suíte saiu com código 1 em “R339-I aceitou a execução 42 com os pacotes da execução 41 ativos”. | A repetição divergente falhou. Manifesto idêntico e serviços saudáveis passaram sem nova migração. ZIP alterado e registro ativo ausente foram rejeitados. A suíte retornou 0. |

## Comandos de comparação

No Windows, com Node.js 24.22.3 e pnpm 11.25.0, usamos as dependências já instaladas com `$env:PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN='false'`. Os comandos abaixo partem da raiz do projeto.

**V · [Verificação e restauração](../apps/api/test/backup.test.ts)** — seis falhas e um controle aprovado antes. Sete aprovações depois.

```sh
pnpm exec vitest run apps/api/test/backup.test.ts -t R339 --reporter=verbose --hideSkippedTests
```

**P · [Partidas e placar](../e2e/regressao-fd0af31.spec.ts)** — oito falhas antes e oito aprovações depois, em desktop e celular emulado. Cada comparação usou o build correspondente.

```sh
pnpm build
pnpm exec playwright test --grep R339 --workers 3
```

**B · [Repetição da publicação](../deploy/test/publication-retry.sh)** — código 1 antes e 0 depois. O teste usa diretórios temporários, pacotes sintéticos e substitutos locais para os serviços.

```sh
bash deploy/test/publication-retry.sh
```

## Suíte completa

`pnpm check` saiu com código 0. Lint, checagem de tipos, 157 testes Vitest em oito arquivos, builds e 54 testes Playwright passaram. Os quatro testes de publicação de [ci.yml](../.github/workflows/ci.yml) também retornaram 0. No Windows, o executável Bash usado foi o do Git.

```sh
pnpm check
bash deploy/test/publication-retry.sh
bash deploy/test/manifest.sh
pwsh -NoProfile -File deploy/test/manifest.ps1
bash deploy/test/activation.sh
```

## Seleção da partida no teste de gestão

As duas tentativas do [CI nº 39](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52808555111) em `fd6876b6f57b6ad273020313ea671520d942f6f8` terminaram com 53 testes Playwright aprovados e o cenário móvel de gestão acima de 90 segundos. O fluxo móvel sozinho passou. Na reprodução local com dois processos, o registro do Playwright mostrou que o clique em “Como os times são calculados?” ficou aguardando um elemento oculto.

**Entrada e resultado esperado** — Em `e2e/management.spec.ts`, executar primeiro o cenário de computador, que cancela a partida de 05/01/2027, e depois o de celular, que confirma a de 12/01/2027. O visitante deve abrir a explicação da partida confirmada e consultar os pesos e as referências dessa escalação.

**Reprodução e correção** — Antes de trocar o seletor, acrescentamos `expect(explanation).toBeVisible()` antes do clique. Em `fd6876b`, a asserção falhou no celular com `Expected: visible` e `Received: hidden`. O primeiro texto da página pertencia à escalação recolhida de 05/01. Restringimos os seletores ao cartão com o título da data em teste. A mesma asserção e as verificações do conteúdo passaram nos dois projetos, com 25,1 s no computador e 27,9 s no celular. A aplicação e os limites de tempo permaneceram iguais.

Comando executado nas duas versões com bancos descartáveis e diretórios de saída distintos (respectivamente `qa-serial-fd6876b` e `qa-serial-green-fd6876b`).

```powershell
$env:PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN='false'
$env:NODE_ENV='test'
node node_modules/@playwright/test/cli.js test e2e/management.spec.ts --workers=1 --output=.artifacts/qa-serial-fd6876b
```

Após o ajuste, repetimos os cinco comandos da seção anterior. Todos retornaram 0, com 157 testes Vitest, 54 testes Playwright e os quatro testes de publicação aprovados. A publicação depende da aprovação do CI no commit que gerar os artefatos, conforme [AGENTS.md](../AGENTS.md).
