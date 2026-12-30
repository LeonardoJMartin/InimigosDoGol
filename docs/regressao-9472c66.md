# Oito correções sobre a revisão `9472c66`

Base anterior de todos os casos — `9472c667297e0e512093db4a64924f87df4889ed`. As alterações e este registro pertencem à mesma entrega local. Cada cenário entrou na suíte antes da respectiva correção. Usamos SQLite em memória ou em diretório temporário, Chromium local e serviços simulados. Nenhuma cópia de produção foi usada.

## Evidência por falha

Os identificadores A, P e B remetem aos comandos reproduzíveis abaixo. Cada linha mostra a asserção conferida na base anterior e o resultado exigido e obtido ao repetir o mesmo teste.

| Caso e comando | Entrada do teste | Falha observada em `9472c66` | Resultado esperado e obtido na correção |
| --- | --- | --- | --- |
| 1 · P · `REV-1` | Cancelar a partida divulgada com a aba aberta. Voltar ao foco, clicar na mesma seção ou retirar o jogo do placar. Repetir no início ao recuperar o foco. | Nos três caminhos a escalação mostrou “Escalação confirmada” em vez de “Cancelada”. No início faltou “Nenhuma escalação divulgada.” | Os quatro testes passaram. A situação e o resumo são relidos. Um gol muda apenas a revisão do contador e não dispara nova leitura da temporada. |
| 2 · A · `REV-2` | Alterar o jogador 1 para uma posição desconhecida, duas iguais ou três posições. | As três asserções `toThrow` falharam. O verificador aceitou os cadastros. | As três cópias foram rejeitadas com indicação do jogador 1. O cadastro íntegro passou. |
| 3 · A e P · `REV-3` | Na avaliação, usar objeto, ID repetido, inexistente, zero ou texto. Alterar também as listas de ativos da partida e da estreia. Na gestão, abrir o jogo 2 com uma amostra em formato de objeto. | A aceitou as sete alterações. Em P o alerta não apareceu e a tela ficou vazia ao executar `join` sobre um objeto. | A rejeitou as amostras inválidas. P exibiu o alerta, impediu a confirmação da amostra e permitiu abrir o jogo 1 sem erro de página. |
| 4 · A · `REV-4` | Inverter o placar de 1 × 0 para 0 × 1 com o gol no outro time, conservando as avaliações. Em outra etapa, trocar apenas o autor do gol no 12º jogo. | As duas chamadas de verificação deveriam lançar erro e ambas passaram. Salvar novamente o primeiro resultado mudou o rating. | Ambas as divergências foram identificadas na respectiva partida. A verificação preservou os dados. A cópia recalculada com 12 jogos passou. |
| 5a · A · `REV-5a` | Gravar a situação desconhecida `confirmada` numa partida sem lançamentos. | O verificador não lançou o erro esperado. | Rejeitou a situação da partida 2. |
| 5b · A · `REV-5b` | Gravar revisão do placar −1 ou revisão da partida 1,5. | O verificador aceitou ambas. | Rejeitou as duas revisões e respeitou versões de banco anteriores às colunas. |
| 5c · A · `REV-5c` | Trocar o atleta 1 por 99 na seleção, no plano e na última publicação. Em outra cópia, remover só o vínculo em `match_players`. | As duas asserções de rejeição falharam. | Rejeitou ambas as seleções da partida 2. A publicação original pode continuar diferente da última. |
| 6 · A · `REV-6` | Criar base 0002 com administrador, oito atletas e partida confirmada. Verificar, migrar e consultar o jogo. | A temporada retornou zero partidas em vez de uma, enquanto o placar tinha uma. A última publicação veio nula. | A 0013 preservou a publicação, a temporada e o placar. A reabertura operacional passou e uma confirmação posterior permaneceu intacta ao repetir as migrações. |
| 7 · B · `REV-7` | Simular MyFinances inativo e HTTP 503 antes da troca, só HTTP 503 antes dela ou queda do túnel após a ativação. | Os três cenários imprimiram `ativou`, “MyFinances preservado” e retornaram 0. | Os três retornaram 1. A falha prévia interrompeu a troca. Após a liberação, houve diagnóstico sem restauração automática. O controle saudável retornou 0. |
| 8 · P · `REV-8` | Navegador em UTC às 01h15 de 01/01/2028, ainda 31/12/2027 em Brasília. | Cabeçalho de 2027, campo com `2028-01-01` em vez de `2027-12-31`. | O formulário abriu em 31/12/2027, preservou a edição manual e sugeriu 01/01/2028 ao criar outro jogo depois da meia-noite de Brasília. |

## Comandos de comparação

**A · [Vitest de restauração](../apps/api/test/backup.test.ts)** — sete testes de regressão falharam na base anterior. Os nove testes do filtro final passaram na correção, incluindo dois controles de compatibilidade.

```sh
pnpm exec vitest run apps/api/test/backup.test.ts -t 'REV-|confere índices' --reporter=verbose --hideSkippedTests
```

O controle de período parcial existente agora gera as avaliações correspondentes ao gol contra antes de verificar a cópia. A primeira implementação de REV-4 comparava números recalculados por igualdade exata. Com o motor de `34846a3`, a atuação do goleiro 5 no sexto jogo resultou em `21.033656453957835`. O cálculo equivalente por fração de jogo produziu `21.033656453957832`. A asserção `not.toThrow` falhou nessa implementação intermediária com “Avaliações divergentes do resultado da partida #6 para o jogador #5.” O controle passou após limitar a tolerância numérica a `1e-12` na reprodução. Os valores armazenados e a continuidade da cadeia de ratings permanecem exatos.

Após ampliar o arquivo de testes, repetimos A com `--root` numa cópia isolada de `git archive 9472c66`, usando as dependências instaladas e sobrepondo apenas `apps/api/test/backup.test.ts`. Os sete testes de defeitos voltaram a falhar nas mesmas asserções, e os dois controles passaram. Uma verificação adicional com 35 jogos calculados pelo motor de `34846a3` passou com inventário `a1-j8-p35`.

**P · [Playwright](../e2e/regressao-fd0af31.spec.ts)** — seis falhas antes, seis aprovações depois. O primeiro seletor da página inicial também encontrava o atalho. Essa execução foi descartada e repetida na base com o texto exato do cartão antes de corrigir a interface.

```sh
pnpm build
pnpm exec playwright test --grep 'REV-' --project desktop --workers 2
```

**B · [Primeira publicação e repetição](../deploy/test/publication-retry.sh)** — saída 1 na base e 0 na correção. O teste usa processos separados, uma pasta temporária e substitutos locais de ativação e serviços.

```sh
bash deploy/test/publication-retry.sh
```

## Validação da entrega local

Windows, Node 24.22.3, pnpm 11.25.0, Chromium, Git Bash e PowerShell. Utilizamos `pnpm_config_verify_deps_before_run=false` com as dependências instaladas, `IDG_E2E_PORT_OFFSET=21000` e `DATABASE_PATH` temporário. O Playwright cria outro banco descartável.

```sh
pnpm db:migrate
pnpm check
bash deploy/test/publication-retry.sh
bash deploy/test/manifest.sh
pwsh -NoProfile -File deploy/test/manifest.ps1
bash deploy/test/activation.sh
for script in deploy/*.sh; do bash -n "$script" || exit 1; done
```

- Migração, lint, tipagem e builds aprovados. Passaram 151 testes Vitest nos oito arquivos e 46 testes Playwright em desktop e celular emulado.
- Os quatro testes de publicação e a sintaxe dos scripts Bash passaram.
- O pacote local Windows foi preparado em diretório temporário com `pnpm --filter @idg/api deploy --prod --legacy --config.hoist=false --offline`. O verificador `node scripts/verify-api-artifact.mjs` conferiu 254 links internos. Migração, backup e verificação do pacote passaram com inventário `a0-j0-p0`.

**Publicação bloqueada.** A validação local não comprova o pacote Linux x86-64. Ainda é necessário o CI verde no commit dos artefatos e a conferência do manifesto da mesma execução, conforme [AGENTS.md](../AGENTS.md) e [ci.yml](../.github/workflows/ci.yml). Não houve envio remoto nem acesso à VPS.
