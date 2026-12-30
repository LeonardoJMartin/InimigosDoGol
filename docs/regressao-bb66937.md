# Regressão das seis falhas encontradas em bb66937

A revisão anterior foi `bb66937ff2077e2f99d183087e6305efa7e4e9f9`, na branch `main`. Primeiro foram incluídos somente os testes. Os comandos A e B abaixo reproduziram os defeitos nessa revisão. Depois das correções, os mesmos testes passaram sem alterações. As execuções usaram Node 24.22.3, pnpm 11.25.0, SQLite em memória ou em diretório temporário e Chromium local.

## Evidências por falha

| Caso e revisão | Teste e comando | Entrada e falha observada antes | Resultado esperado e obtido após a correção |
| --- | --- | --- | --- |
| 1. Restauração · `bb66937` | A · [confere índices, JSON e avaliações de cada participante](../apps/api/test/backup.test.ts) | Uma cópia válida de inventário `a1-j8-p1` foi modificada de cinco formas independentes. A verificação deixou de lançar erro nas cinco asserções `toThrow`. Aceitou ausência de `keepers`, `counts` em formato de objeto, placar incompatível com contadores, placar incompatível com eventos e contador atribuído ao time errado. | Rejeitou as cinco variantes e identificou a partida. Aceitou a cópia íntegra e o controle com gol contra e goleiro parcial histórico. |
| 2. Conferência de estreias · `bb66937` | A · [impede confirmar ou substituir amostras após outra tela transferir uma estreia](../apps/api/test/historical-lineups.test.ts) | Dados da versão 0009 migrados até 0012. A conferência mostrava os atletas 10 e 11. Cancelar o jogo anterior acrescentou a estreia de 9. As duas chamadas com a revisão antiga foram aceitas, sem o `MatchConflict` esperado. | As duas ações desatualizadas geraram conflito e mantiveram a conferência pendente. As ações com a revisão atual passaram. Recalcular sem mudar as amostras preservou a revisão. |
| 3. Cancelamento · `bb66937` | B · [bloqueia cancelamento com data alterada após falha ao atualizar o histórico](../e2e/navigation.spec.ts) | Salvar a preparação de 01/02/2027, devolver HTTP 502 ao reler o histórico e editar a data para 08/02. O botão “Cancelar partida” permaneceu habilitado. A asserção `toBeDisabled` recebeu `enabled`. | A data de referência vem da gravação. O botão ficou desabilitado, a opção de limpeza apareceu e voltar a 01/02 reabilitou o cancelamento. A ação também confere a data recebida antes de pedir confirmação. |
| 4. Gráfico · `bb66937` | B · [mantém o histórico e a navegação quando o gráfico falha](../e2e/navigation.spec.ts) | Retornar HTTP 404 somente para o módulo do gráfico ao abrir o perfil de um atleta com histórico. O aviso e o título “Histórico de partidas e rating” ficaram ausentes. | A falha ficou restrita à região do gráfico. O aviso, o histórico e a variação de 50,00 para 51,00 permaneceram visíveis, com navegação para o início disponível. |
| 5. Prévia efetiva · `bb66937` | A · [confere jogadores únicos e sinaliza excesso na prévia efetiva](../apps/api/test/management.test.ts) | Um atleta nos dois times deixou o 4 × 4 com sete atletas distintos e o 5 × 5 com nove. Um terceiro caso usou 13 jogadores no 4 × 4. Nos três, os dois indicadores `complete` foram `true` quando deveriam ser `false`. | Os dois times indicaram formação incompleta. As estimativas de 47,50 permaneceram disponíveis nos casos com falta de jogadores. Trocas com o mínimo de atletas distintos foram aceitas e a prévia coincidiu com a força final. |
| 6. Escalação original · `bb66937` | A · [conserva as preferências de cada publicação](../apps/api/test/public.test.ts) e B · [mostra as posições originais após mudança de preferência](../e2e/navigation.spec.ts) | Confirmar, editar as preferências e reconfirmar. A projeção pública omitia `preferences`. O cartão original mostrou “Atleta 1 (goleiro)” em vez de “Atleta 1 (fixo / ala)”. | A API conservou as preferências da primeira e da última publicação sem enviar os registros internos de rating. A quadra respeitou as preferências históricas, a posição manual e o caso sem preferência. |

## Comandos de reprodução

### A — regressões na API

```powershell
pnpm exec vitest run -t "confere índices, JSON|após outra tela transferir|jogadores únicos na prévia efetiva|preferências de cada publicação" --reporter=verbose --hideSkippedTests
```

Antes, os sete casos selecionados falharam. O caso de backup reuniu cinco asserções independentes. Depois, os sete passaram.

### B — regressões de interface

O Playwright usa os builds da revisão em teste. Antes de comparar revisões em outro checkout, instale as dependências com o lockfile e gere os builds correspondentes. Para repetir na base antiga, sobreponha apenas os quatro arquivos de teste da API e o arquivo de navegação indicados na tabela.

```powershell
pnpm build
$env:IDG_E2E_PORT_OFFSET = '16400'
pnpm exec playwright test --grep "bloqueia cancelamento com data alterada|quando o gráfico falha|mostra as posições originais" --project desktop --workers 1
```

Os três casos falharam nas asserções de interface na base antiga e passaram com as correções. A suíte completa também os executou no celular emulado.

## Validação local

```powershell
$env:IDG_E2E_PORT_OFFSET = '17400'
pnpm check
bash deploy/test/publication-retry.sh
bash deploy/test/manifest.sh
pwsh -NoProfile -File deploy/test/manifest.ps1
bash deploy/test/activation.sh
Get-ChildItem deploy/*.sh | ForEach-Object { bash -n $_.FullName; if ($LASTEXITCODE -ne 0) { throw $_.Name } }
```

- Passaram ESLint, TypeScript, 126/126 testes Vitest, os builds e 20/20 testes Playwright em desktop e celular emulado. Os casos focados estão incluídos nesses totais.
- Os quatro testes locais de publicação e a análise de sintaxe dos quatro scripts Bash passaram. As mensagens de falha simulada de saúde e restauração são esperadas pelos testes.
- O diagnóstico independente da revisão também passou nos seis cenários originais.
- A migração com `pnpm db:migrate` passou em banco descartável. O empacotamento local com `pnpm --filter @idg/api deploy --prod --legacy --config.hoist=false` em diretório temporário e `node scripts/verify-api-artifact.mjs` validou 254 links. A migração, a criação e a verificação de backup do pacote Windows passaram com inventário `a0-j0-p0`.

**Publicação concluída em 30 de dezembro de 2026.** Após a validação local no Windows, o [CI nº 32](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52761269375) aprovou o [commit `691ac97`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/691ac9729b2ef7d7b681e6c0694dbf64661d8b62), incluindo os testes de publicação e o pacote Linux x86-64. O [roadmap](../ROADMAP.md#publicação-das-seis-correções-em-30-de-dezembro-de-2026) registra a ativação na Oracle e as verificações de produção e restauração.
