# Oito regressões da revisão 3ae0487

A revisão anterior de todos os casos é `3ae048787831c5a72fa44b65a6540236975a9bce` da `main`. Antes das correções, apenas os quatro arquivos de teste abaixo foram alterados. Para repetir a comparação, leve esses testes à revisão anterior e gere o build de cada versão. Os testes usam SQLite descartável, Chromium local e serviços simulados.

## Comandos na raiz

```bash
# A — apps/api/test/backup.test.ts e apps/api/test/management.test.ts
pnpm exec vitest run apps/api/test/backup.test.ts apps/api/test/management.test.ts -t 3AE --reporter=verbose --hideSkippedTests
# B — e2e/navigation.spec.ts
pnpm build
pnpm exec playwright test e2e/navigation.spec.ts -g 3AE --workers=3
# C — deploy/test/publication-retry.sh
bash deploy/test/publication-retry.sh
```

## Reprodução antes da correção

| Teste, gravidade e comando | Entrada | Asserção que falhou em 3ae0487 | Resultado esperado |
| --- | --- | --- | --- |
| 3AE-R1 · média · B | Atrasar o primeiro placar, exibir a única confirmação, cancelar e liberar a resposta vazia. | Recebeu “Escalação confirmada” em vez de “Cancelada”. | Atualizar a página aberta sem intervenção. |
| 3AE-R2 · média · A e B | Goleiro de aluguel com dois períodos antigos de 30 minutos, um por lado, e gol atribuído. Alterar nomes ou recuperar após cancelamento. | Prévia e gravação lançaram “O goleiro de aluguel deve ficar exclusivamente no gol de um time, sem revezamento.” O seletor retornou vazio em vez de AB. | Mostrar os dois vínculos e preservar períodos, gol e ratings, sem permitir novos registros desse tipo. |
| 3AE-R3 · alta · A e B | Motivo de cancelamento em BLOB `x'4142'` ou com 501 caracteres. Simular o objeto Buffer ao lado de outra partida na gestão. | Nenhuma exceção na restauração. Partidas e Escalação exibiram 0 de 2 itens. | Identificar a partida inválida na verificação e manter o histórico acessível. |
| 3AE-R4 · alta · A | Dez vitórias por 1 × 0 e estreia do #9 na partida #11. Trocar os ativos por [5,6,7,8,9] na amostra individual e na avaliação. Repetir sem IDs na avaliação, com lista da partida e com estreia no gol usando [1,2,3,4,9]. | A prévia divergiu da nota gravada, mas a verificação não lançou erro nas seis variantes. | Recusar a divergência de estreia antes de restaurar. |
| 3AE-R5a e R5b · média · A | Na original, substituir #1 por #999 na equipe e nos ratings. Na última, alterar média, total e diferença para 100, 85 e 37,5 com notas 50 e revezamento 40. Variar também a força de revezamento e a estimativa de aluguel. | Nenhuma exceção para o ID inexistente, o total 85 em lugar de 47,5 ou as duas adulterações no gol. | Conferir cadastro e componentes com a própria divulgação, aceitando inativos substituídos. |
| 3AE-R6 · média · A | Chave de criação `ilegivel` ou binária em partida confirmada. | Nenhuma exceção para as duas chaves incompatíveis com o editor. | Recusar chaves inválidas e preservar UUID e ausência de chave. |
| 3AE-R7 · média · A | Gravar `invalido`, 29/02/2027 ou BLOB na confirmação externa. Consultar o lembrete em 10/02/2035. | A verificação aceitou as três alterações. A API retornou `overdue=false` para `invalido` e conservou as duas datas inválidas. | Rejeitar a cópia e indicar confirmação desconhecida e atrasada na API. |
| 3AE-R8 · média · C | Repetir o mesmo SHA com manifesto e serviços válidos. Retirar os dois HTMLs, arquivos individuais dos sites e da API, esvaziar o JS ou retirar a entrada do aplicativo. | Saída 0 com “Versao ja ativa e verificacoes aprovadas” nos 13 casos incompletos. | Sinalizar instalação incompleta com erro, sem ativar nem migrar. |

Na base, A teve 12 falhas e um controle válido aprovado após incluir a estimativa de aluguel. B teve oito falhas, quatro em cada dispositivo. C saiu com código 1 ao detectar os falsos sucessos. A sincronização do primeiro placar foi adaptada ao alvo ES2023 antes de repetir B nas duas versões.

**R4 na versão 0009.** A migração 0010 liga à data da partida as amostras de resultados finalizados. Antes dela, a verificação ignorava a amostra individual. O teste adicional `3AE-R4 confere antes da migração` alterou apenas a lista do estreante #9 na 0009 para [6,7,8,9]. A asserção `expected [Function verify] to throw an error` falhou tanto na base isolada quanto na primeira correção. Repeti A com os testes definitivos sobre uma cópia de `git archive 3ae0487`, com `--root` apontando para a cópia. Foram 13 falhas e um controle aprovado.

## Causas, correções e resultados dos mesmos testes

| Falha | Causa e alteração | Resultado após a correção | Arquivos da aplicação e testes |
| --- | --- | --- | --- |
| R1 | A chave vazia representava tanto a espera quanto o primeiro placar vazio. A chave agora distingue a espera e continua ignorando mudanças exclusivas de gols. | A partida passou a “Cancelada” sem clique ou recarga nos dois dispositivos. | [public.tsx](../apps/web/src/public.tsx), [navegação](../e2e/navigation.spec.ts) |
| R2 | A exclusividade do aluguel era verificada antes da exceção histórica. A prévia efetiva e a gravação reconhecem o mesmo goleiro com modalidade e períodos parciais já salvos nos dois lados. O seletor mostra o vínculo existente. | Corrigiu e recuperou sem alterar avaliações, duração ou autoria. Recusou períodos novos, exclusão de período e remoção da atribuição. O seletor mostrou AB em ambos os dispositivos. | [validation.ts](../apps/api/src/domain/validation.ts), [service.ts](../apps/api/src/domain/service.ts), [composition.tsx](../apps/web/src/management/composition.tsx), [gestão](../apps/api/test/management.test.ts), [navegação](../e2e/navigation.spec.ts) |
| R3 | A consulta omitia o motivo e o React recebia o objeto binário diretamente. A restauração usa o esquema do editor. A gestão identifica o motivo inválido e só leva texto ao formulário. | Rejeitou os dois motivos na partida #1. As duas páginas mostraram dois itens e permitiram abrir a partida #2 em computador e celular. | [backup.ts](../apps/api/src/db/backup.ts), [matches.tsx](../apps/web/src/management/matches.tsx), [backup](../apps/api/test/backup.test.ts), [navegação](../e2e/navigation.spec.ts) |
| R4 | O verificador partia da própria nota de estreia, mesmo com amostra disponível. A verificação, a prévia e o recálculo compartilham a contagem de jogos e a média por função do histórico anterior. | Recusou as divergências da partida #11 e do atleta #9, inclusive na 0009. A cópia válida migrou sem alterar avaliações. A amostra individual prevaleceu sobre a geral e o cadastro atual. O 12º jogo preservou as notas íntegras. | [rating.ts](../apps/api/src/domain/rating.ts), [service.ts](../apps/api/src/domain/service.ts), [backup.ts](../apps/api/src/db/backup.ts), [gestão](../apps/api/test/management.test.ts) |
| R5a e R5b | A validação comparava duas listas internas e conferia apenas a aritmética dos totais. Agora consulta todos os IDs cadastrados e reproduz linha, gol e total com os parâmetros da divulgação. | Rejeitou #999, média 100, revezamento incorreto e estimativa de aluguel adulterada. Aceitou a divulgação original com atleta substituído e inativo, mesmo após mudança dos ratings atuais. | [backup.ts](../apps/api/src/db/backup.ts), [validation.ts](../apps/api/src/domain/validation.ts), [rating.ts](../apps/api/src/domain/rating.ts), [backup](../apps/api/test/backup.test.ts), [gestão](../apps/api/test/management.test.ts) |
| R6 | A consulta ignorava a chave que o formulário reenvia. Desde a 0002, a verificação aplica o esquema de UUID a toda chave preenchida. | Rejeitou texto inválido e BLOB na partida #2. Aceitou UUID, valor nulo e esquemas sem a coluna. | [backup.ts](../apps/api/src/db/backup.ts), [backup](../apps/api/test/backup.test.ts) |
| R7 | A comparação de 30 dias com `NaN` devolvia falso. Verificação e lembrete compartilham a validação da data ISO com fuso a partir da 0004. | Recusou os três valores inválidos. A API devolveu data nula e atraso para os textos inválidos. O limite exato de 30 dias permaneceu válido. | [backup-routes.ts](../apps/api/src/backup-routes.ts), [backup.ts](../apps/api/src/db/backup.ts), [validation.ts](../apps/api/src/domain/validation.ts), [backup](../apps/api/test/backup.test.ts) |
| R8 | O retorno antecipado conferia manifesto e serviços sem verificar a instalação. A versão candidata e a ativa agora exigem módulos essenciais da API, HTML e recursos locais de ambos os sites. | Recusou as 13 instalações incompletas com erro explícito e manifesto intacto. A repetição íntegra passou sem nova migração. | [publicador](../deploy/deploy-publication-release.sh), [repetição](../deploy/test/publication-retry.sh) |

Os testes focados passaram com 14 casos em A e oito em B. C passou incluindo os controles anteriores. Como conferência adicional de R2, o trecho do diagnóstico fornecido que usa o serviço de `b475656` gerou partidas dos dois tipos de goleiro em memória. As duas passaram na verificação em 1.0.0 e 1.2.1 com inventário `a1-j10-p1` e aceitaram a correção. As orientações operacionais foram atualizadas no [README](../README.md) e no [guia de implantação](../deploy/README.md).

## Validação completa local

Node.js 24.22.3, pnpm 11.25.0, Git Bash e PowerShell no Windows. A execução usou as dependências instaladas, `PNPM_CONFIG_VERIFY_DEPS_BEFORE_RUN=false`, `IDG_E2E_PORT_OFFSET=18300` e um caminho novo para `DATABASE_PATH` no diretório temporário. O Playwright criou seu próprio SQLite. Os serviços do sistema e as respostas HTTP dos testes de publicação foram simulados.

```bash
pnpm db:migrate
pnpm check
bash deploy/test/publication-retry.sh
bash deploy/test/manifest.sh
pwsh -NoProfile -File deploy/test/manifest.ps1
bash deploy/test/activation.sh
for script in deploy/*.sh deploy/test/*.sh; do bash -n "$script" || exit 1; done
source deploy/deploy-publication-release.sh
verify_site apps/web/dist/public && verify_site apps/web/dist/admin
```

- Migrações, lint, TypeScript e build da API e dos dois sites aprovados. Vitest passou em 176 de 176 testes, com 14 novos. Playwright passou em 70 de 70, com quatro novos cenários em cada projeto, desktop e Pixel 7 emulado.
- A suíte cobriu reabertura e autenticação de uma cópia válida, rejeição de inconsistências, migração direta e em etapas, recálculo, estatísticas, troféus, sorteio, consultas públicas e de gestão, placar ao vivo e recuperação de partidas. Uma verificação adicional com SQLite em memória migrou um rascunho da 0001 à 0013 mantendo o inventário `a1-j0-p1` e a chave nula.
- Os quatro testes de publicação do [CI](../.github/workflows/ci.yml), a sintaxe dos sete scripts e a verificação dos arquivos dos builds locais passaram. Os comandos compilados `migrate.js`, `backup-cli.js backup` e `backup-cli.js verify` passaram em outro SQLite descartável com inventário `a0-j0-p0`.

Nenhuma alteração de esquema, pesos ou versão do modelo. A verificação da instalação cobre os arquivos de entrada e referências diretas dos HTMLs. Os hashes do manifesto identificam os ZIPs recebidos. Não houve push, acesso à VPS ou publicação. A publicação permanece bloqueada até a aprovação do CI do commit dos artefatos, incluindo o empacotamento Linux.
