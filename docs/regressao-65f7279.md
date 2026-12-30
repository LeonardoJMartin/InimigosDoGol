# Validação das sete correções de `65f7279`

Os testes detectaram as sete falhas em uma cópia de `0595605`, revisão imediatamente anterior às correções. Os mesmos cenários passaram com o código de `65f7279`. A revisão de trabalho `195b9c0` só acrescentou documentação àquela versão. Esta verificação foi retrospectiva, com SQLite temporário e Chromium local.

| Falha | Teste e condição | Resultado em `0595605` | Resultado corrigido |
| --- | --- | --- | --- |
| 1. Rating de estreia | [Gestão](../apps/api/test/management.test.ts) · inativar um jogador antes de cancelar a estreia ou incluir um estreante ao corrigir a partida | O atleta 8 saiu da amostra. A nota inicial passou de 50,1994 para 51,9044. | A lista e a nota da primeira finalização foram preservadas. |
| 2. Estimativa anual | [Temporada pública](../apps/api/test/public.test.ts) · avançar para 2028 sem estreia em 2027 | A estimativa de 2027 caiu de 52,6669 para 50. | O valor de 2027 permaneceu igual, mesmo após mudança cadastral e estreia em 2028. |
| 3. Backup inconsistente | [Restauração](../apps/api/test/backup.test.ts) · danificar uma cópia válida | A verificação aceitou índice ausente, JSON inválido, avaliação de outro jogador e histórico ausente. | Rejeitou os quatro defeitos e aceitou a cópia íntegra. |
| 4. Banco operacional | [Fundação do SQLite](../apps/api/test/foundation.test.ts) · abrir banco ausente, vazio ou sem administrador e verificar perda de acesso | A abertura teve sucesso nos três casos. A saúde continuou em HTTP 200 após remover o administrador. | Recusou os três bancos e respondeu 503 após a perda do administrador. |
| 5. Prévia desatualizada | [Escalação](../e2e/draw-flow.ts) · apagar a data com a prévia visível | Nenhum dos seis valores foi marcado como indisponível. | Os seis valores ficaram indisponíveis e o sorteio foi bloqueado até uma data válida. |
| 6. Visibilidade de troféus | [Navegação](../e2e/navigation.spec.ts) · simular gravação seguida de HTTP 502 na resposta | A tela não mostrou a divulgação habilitada após a gravação. | A tela consultou o estado salvo, sincronizou a outra aba e indicou quando a confirmação ficou indisponível. |
| 7. Erros da API | [API Fastify](../apps/api/test/foundation.test.ts) · enviar JSON inválido, XML e corpo acima do limite | HTTP 500 nos três casos. | HTTP 400, 415 e 413, respectivamente. Erros internos continuaram sem expor detalhes. |

## O que a comparação revelou

O teste original da prévia passou na versão antiga. Antes de apagar a data, ele iniciava outra consulta válida, que já limpava os valores. O teste ampliado parte de uma prévia carregada e cobre também uma data anterior a 2027. O cenário de resposta atrasada foi mantido.

O teste original de abertura deixou uma conexão inesperada aberta e falhou na limpeza do Windows com `EPERM`. Esse erro foi descartado como evidência. Os três casos agora são independentes e fecham a conexão mesmo se houver regressão. As verificações de backup e códigos HTTP registram múltiplas divergências na mesma execução.

## Como repetir

Use o checkout que contém este registro, Node 24, pnpm do projeto, Chromium do Playwright e Bash. O exemplo extrai só o código antigo e sobrepõe os testes selecionados. A base conserva suas próprias migrações até a 0011. A preparação específica da migração 0012 roda na suíte corrigida.

```bash
mkdir -p .artifacts || exit 1
base=$(mktemp -d .artifacts/regressao.XXXXXXXX) || exit 1
git archive 0595605 | tar -x -C "$base" || exit 1
cp apps/api/test/{backup,foundation,management,public}.test.ts "$base/apps/api/test/"
cp e2e/{draw-flow.ts,navigation.spec.ts} "$base/e2e/"
filtro='confere índices, JSON|recusa banco|sinaliza a perda do administrador|preserva os erros do corpo|mantém a amostra ao transferir|inclui um estreante em correção|conserva a estimativa anual'
(
  cd "$base" || exit 1
  pnpm install --frozen-lockfile && pnpm build || exit 1
  pnpm exec vitest run -t "$filtro" --reporter=verbose --hideSkippedTests
  IDG_E2E_PORT_OFFSET=22500 pnpm exec playwright test --grep 'gestão completa|reconcilia a divulgação' --project desktop --workers 1
)
```

Na base antiga, confira as asserções da tabela. O Vitest registrou 9 falhas em 10 casos selecionados. O controle que inativa o jogador **depois** do cancelamento passou nas duas versões. Ambos os testes de navegador falharam na base antiga.

Na raiz da versão corrigida, execute os comandos abaixo.

```bash
pnpm exec vitest run -t "$filtro" --reporter=verbose --hideSkippedTests
IDG_E2E_PORT_OFFSET=14500 pnpm check
bash deploy/test/publication-retry.sh
bash deploy/test/manifest.sh
pwsh -NoProfile -File deploy/test/manifest.ps1
bash deploy/test/activation.sh
```

Resultado local na versão corrigida — 10/10 casos selecionados, 120/120 testes Vitest e 14/14 testes Playwright em desktop e celular emulado. Lint, TypeScript, build e os quatro scripts de implantação passaram. Os 10 casos selecionados fazem parte dos 120.
