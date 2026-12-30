# Inimigos do Gol — Roadmap de desenvolvimento

**Versão 1.0 — planejamento aprovado para 2027**

O planejamento segue as [regras de negócio](./REGRAS_DE_NEGOCIO.md) e a [arquitetura técnica aprovada](./ARQUITETURA.md). O objetivo prioritário é disponibilizar o registro de partidas para o início da temporada de 2027 e evoluir as demais funcionalidades durante o período de coleta do histórico.

O último encontro de 2026 está previsto para ocorrer na semana de 22 de dezembro, antes da pausa de fim de ano, conforme informado pelo grupo. A temporada regular do sistema começará na primeira partida de 2027. A data exata da retomada dependerá do calendário do futebol.

## Correções de QA publicadas em 29 de dezembro de 2026

A revisão das alterações sobre `c15dc6c` identificou quatro falhas na recuperação de partidas e nas amostras de estreia. O QA independente aprovou as quatro correções após reexecutar 76 testes focados e verificar casos adicionais em SQLite isolado.

### QA-01 — Alta — Rating de estreia após migrar uma remarcação

- [x] A [migração 0010](./apps/api/drizzle/0010_historical_lineups.sql) remove as amostras que a versão 0009 deixou em partidas remarcadas sem resultado. A referência de um cancelamento recuperável permanece disponível.
- Após dez jogos de 4 × 4, o teste cancelou a estreia do nº 9, inativou o nº 8 e o substituiu pelo nº 10 na remarcação. Tanto em preparação quanto em confirmação, a prévia efetiva e a gravação coincidiram antes do arredondamento. Os valores exibidos foram **51,90** para o nº 9 e **55,07** para o time A. A recuperação sem remarcação manteve **50,20** e **54,81**.

### QA-02 — Alta — Rascunho cancelado tratado como resultado histórico

- [x] A migração distingue cancelamentos comprovados de resultados cuja origem a versão 0009 não permite determinar. A gestão sinaliza **Conferir histórico** nesses casos e exige o cadastro atual. A prévia e a finalização rejeitaram o nº 2 na linha após a mudança para goleiro de aluguel no rascunho cancelado. A recuperação comprovada preservou sua função original.
- As novas amostras guardam a data de referência em `opening_cohorts.source_date`. As de origem incerta ficam fora do cálculo. O [procedimento de atualização](./deploy/README.md) explica como localizar os registros para conferência em uma cópia anterior.

### QA-03 — Alta — Perda de atuação parcial de goleiro após reabertura

- [x] A [API](./apps/api/src/domain/validation.ts) e o [editor](./apps/web/src/management/result.tsx) preservam os períodos históricos e os gols atribuídos até salvar a remarcação com limpeza. O teste recuperou uma atuação de 30 minutos com um gol sofrido após cancelamento, preparação e confirmação.
- O [teste do editor](./e2e/recovery.ts) simulou a leitura do resultado antigo, alterou a data e voltou à original sem salvar. Conferiu o envio da atuação e da atribuição na finalização. Rascunhos nunca finalizados, inclusive cancelados, permitem corrigir lançamentos inválidos.

### QA-04 — Média — Divergência após retorno automático à preparação

- [x] O [serviço de partidas](./apps/api/src/domain/service.ts) conserva as escalações em `prepareHistory()` e aplica a mesma seleção de amostra na prévia efetiva e no recálculo. O teste recuou o relógio de 12/01 para 11/01, inativou o nº 8 e recuperou a estreia do nº 9 com a referência original. A remarcação com limpeza renovou a amostra. Uma correção de data do jogo finalizado preservou a referência.

**Validação local** — O `pnpm check` aprovou lint, TypeScript, 101 testes Vitest, builds e 12 testes Playwright em computador e celular emulado. Os testes de publicação, manifesto e ativação também passaram. Cinco bancos temporários criados com o código de `c15dc6c` passaram da 0009 para a 0010 com integridade e chaves estrangeiras verificadas. Os [testes de migração](./apps/api/test/historical-lineups.test.ts) e de [reprocessamento](./apps/api/test/management.test.ts) cobrem as regressões. A validação usou dados sintéticos, sem alterar a produção.

## Visão geral das entregas

| Etapa | Entrega | Situação |
|---|---|---|
| 0 | Regras de negócio, arquitetura e roadmap revisados | Concluída |
| 1 | Fundação técnica e identidade visual | Concluída e validada por QA e CI |
| 2 | Gestão de jogadores, partidas e motor inicial de rating | Concluída e validada por QA e CI |
| 3 | Primeira versão do site público e publicação | Concluída; publicada em HTTPS e login administrativo confirmado |
| 4 | Rankings completos, troféus e retrospectiva | Concluída e aprovada por QA, CI e validação interna na VPS |
| 5 | Calibração e liberação da escalação inteligente | Modelo 1.2.1 em produção. Coleta em 0 de 10 partidas válidas. Calibração e liberação pendentes |
| 6 | Melhorias e fechamento da temporada | Planejada |

**Produção em 30/12/2026** — Às 16h30 de Brasília, a VPS Oracle passou a executar a [versão `a3574dd`](#publicação-de-a3574dd-em-30-de-dezembro-de-2026), com sete correções de restauração, atualização das consultas públicas, histórico de goleiros e publicação.

A coleta começará com a primeira partida da temporada de 2027. A ativação do sorteio inteligente dependerá de pelo menos dez partidas realizadas e finalizadas, 4 × 4 ou 5 × 5, e da validação do algoritmo. Semanas sem jogo e cancelamentos poderão estender o período de coleta.

```mermaid
flowchart LR
    D[Documentação] --> F[Fundação e design]
    F --> G[Gestão, partidas e rating inicial]
    G --> P[Site inicial publicado]
    P --> C[Coleta semanal de dados]
    P --> R[Rankings e troféus]
    R --> M[Sugestão automática e testes]
    C --> V[10 partidas finalizadas]
    M --> A[Calibração e validação]
    V --> A
    A --> S[Sorteio inteligente]
    R --> T[Retrospectiva e evolução]
    S --> T
```

## Etapa 0 — Documentação

- [x] Definir requisitos funcionais, regras de negócio e critérios de estatísticas.
- [x] Definir modalidades de goleiro, rodízio, rating, troféus e visibilidade.
- [x] Aprovar a stack técnica considerando a VPS Oracle.
- [x] Criar o repositório privado no GitHub e publicar as primeiras versões das regras de negócio e da arquitetura.
- [x] Revisar as regras de negócio, a arquitetura e o roadmap com QA e PO.
- [x] Validar e publicar a versão revisada dos documentos no repositório.

## Etapa 1 — Fundação técnica e identidade visual

- [x] Inicializar os projetos React/Vite e Node.js/Fastify em TypeScript, seguindo a estrutura de repositório definida.
- [x] Configurar SQLite, Drizzle, migrações e ambiente local de desenvolvimento.
- [x] Configurar verificações, testes e build no GitHub Actions.
- [x] Definir escudo, cores, tipografia, layout responsivo e componentes compartilhados.
- [x] Preparar os dois espaços de navegação, público e administrativo.

**Critério de conclusão** — aplicação e testes executáveis localmente, banco inicial criado por migrações e identidade visual definida para as interfaces.

**Resultado da implementação** — monorepo pnpm com builds independentes para o site público e a gestão, API Fastify compartilhada, SQLite com WAL e migração da configuração inicial de visibilidade dos troféus, desabilitada por padrão. Identidade visual definida com escudo IDG, paleta verde e lima, Barlow Condensed e Inter, componentes compartilhados e navegação responsiva. Instruções disponíveis no [README](./README.md).

**Validação local** — instalação com lockfile congelado, migração, lint, verificação de tipos e builds concluídos. Vitest aprovou 3 testes de integração e Playwright aprovou 6 testes de navegação em desktop e celular, incluindo os servidores de desenvolvimento. O critério de conclusão foi atendido localmente. A autenticação e as operações administrativas serão entregues na etapa 2.

**Revisão QA** — os três achados da revisão independente foram corrigidos e aprovados na segunda análise. A verificação TypeScript inclui as configurações e os testes de navegador, o CI está configurado para gerar o pacote Linux x86-64 da API com as dependências nativas e verificar a migração no pacote, e a navegação atualiza o título e o foco na troca de páginas. A responsividade foi conferida de 320 a 1440 pixels. A suíte completa passou novamente (3 testes Vitest e 6 Playwright), e o pacote da API foi validado localmente no Windows com migração e health check.

**Revalidação QA** — uma nova rodada independente identificou um link do pacote da API que apontava para o monorepo. O empacotamento foi corrigido e o CI passou a verificar links externos, quebrados e absolutos em Linux antes de compactar o artefato. O pacote corrigido, gerado fora do monorepo no Windows, apresentou 115 links internos, nenhum externo, dependências resolvidas no próprio pacote, migração e health check aprovados. A instalação reproduzível e a suíte completa passaram novamente, com 3 testes Vitest e 6 Playwright. QA aprovou a etapa localmente sem novos achados pendentes.

**Validação remota** — o commit `5ceedb2` foi publicado na branch `main`, e o [GitHub Actions — execução nº 1](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/50558930171) concluiu com sucesso em 20 de dezembro de 2026 (UTC). A instalação, as migrações, o lint, a verificação TypeScript, os 3 testes Vitest, os 6 testes Playwright e os builds foram aprovados no Linux. O pacote da API passou na verificação dos 115 links internos e na migração, e os artefatos `web-public`, `web-admin` e `api-linux-x64` foram publicados. A Etapa 1 está concluída, registrada no GitHub e liberada para o início da Etapa 2.

## Etapa 2 — Gestão de jogadores, partidas e motor inicial de rating

Esta etapa implementa a operação essencial para coletar os dados completos desde a primeira partida registrada.

- [x] Configurar autenticação administrativa com Better Auth e cadastro público desabilitado.
- [x] Implementar cadastro, edição, consulta, inativação e reativação de jogadores e goleiros, preservando o histórico.
- [x] Implementar temporadas anuais e seleção de participantes a partir da lista do WhatsApp.
- [x] Criar a escalação manual nos formatos 5 × 5 e 4 × 4, com jogadores em rodízio, inclusão de convidados e configuração do goleiro de cada equipe.
- [x] Permitir escalação em preparação, validar as vagas exigidas e os participantes únicos antes de confirmar a composição.
- [x] Permitir cancelamento de partidas com motivo opcional, remarcação de datas e semanas sem futebol, garantindo que as partidas não realizadas fiquem fora das estatísticas.
- [x] Preservar a diferença entre a escalação divulgada e a composição efetiva, registrando ausências, participação real e trocas excepcionais de equipe.
- [x] Implementar formulário de partida para placar, gols, assistências opcionais e gols contra.
- [x] Registrar informações opcionais do goleiro em revezamento, distinguindo atuação completa e parcial.
- [x] Validar a composição e o formato efetivos, a correspondência entre placar e gols, os participantes associados a cada evento e os demais dados necessários antes de finalizar, inclusive no lançamento retroativo.
- [x] Permitir lançamento retroativo, finalização e correções posteriores de forma transacional, com reprocessamento do histórico quando necessário.
- [x] Implementar e testar a fórmula inicial de rating individual com os pesos acordados, prazo provisório e parâmetros versionados. Considerar as modalidades de goleiro e a avaliação do desempenho recente.
- [x] Implementar a força das equipes (75% linha, 25% goleiro), os jogadores em rodízio com peso igual, o recálculo imediato durante a edição manual e a indicação de dados insuficientes.
- [x] Armazenar ratings individuais anteriores e posteriores à partida e os valores históricos das composições, permitindo recalcular cronologicamente as avaliações após correções.
- [x] Exibir a fórmula de rating vigente e o cálculo da força das equipes nas ações informativas da gestão, sinalizando a fase de calibração e mantendo o sorteio automático indisponível.
- [x] Implementar consultas administrativas do histórico e dos dados lançados.

**Critério de conclusão** — o administrador consegue registrar uma partida completa em 5 × 5 ou 4 × 4, desde a lista dos participantes até a correção de um resultado finalizado, incluindo rodízio, gols sem assistência e recálculo do rating. Também consegue cancelar ou remarcar partidas, preservando as estatísticas. O motor inicial funciona na escalação manual e atualiza o rating desde a primeira partida.

**Resultado da implementação** — procedimento local de provisionamento da conta de gestão com Better Auth, sessões administrativas e cadastro público desabilitado. Cadastro de atletas e temporadas anuais, escalação manual com quadra interativa, rodízio e três modalidades de goleiro, lançamento retroativo, placar e eventos, cancelamento, remarcação e correções transacionais. As composições divulgadas original e mais recente são preservadas; a composição efetiva, os ratings individuais e as forças calculadas são armazenados com a versão e os parâmetros do modelo. As consultas administrativas incluem histórico por temporada e evolução individual.

**Modelo inicial 1.0.0** — rating geral inicial de 50,00, provisório nas cinco primeiras partidas. A avaliação combina resultado ajustado pela força do adversário (60%), saldo limitado a cinco gols (20%) e desempenho individual (20%). Na linha, gols e assistências têm 10% cada, normalizados até três eventos por partida; no gol, a avaliação usa gols sofridos por 60 minutos, com componente neutro quando os dados são insuficientes. A atualização considera 60% da avaliação atual e 40% da média dos últimos cinco desempenhos, incluindo o atual, com taxa de 35% durante o período provisório e 18% depois. A força coletiva usa 75% da média de linha, incluindo rodízio, e 25% da força do gol; referências iniciais de 70,00, 50,00 e 40,00 para aluguel, fixo e revezamento. O sorteio inteligente permanece indisponível durante a calibração.

**Revisão QA independente** — a primeira análise identificou vulnerabilidade de autorização com URLs percent-encoded, inconsistências de tempo e modalidade no gol, prévia de escalação, idempotência, snapshots de publicação, lançamento retroativo de inativos e importação do teste E2E. Os achados foram corrigidos e a segunda análise aprovou a implementação sem bloqueios pendentes, com 13 testes Vitest, TypeScript e oito tentativas anônimas por caminhos codificados bloqueadas. A revisão complementar confirmou a preservação do Host pelo proxy Vite e a acessibilidade do seletor de eventos, sem novos bloqueios.

**Validação local** — instalação com lockfile congelado, migrações, lint, TypeScript e builds aprovados. A suíte Vitest passou 13 testes, incluindo ausência, transferência de equipe, gol contra, 0 × 0, assistências, atuações no gol, idempotência, cancelamento, remarcação, histórico entre temporadas e correção atômica. Playwright passou 8 testes em desktop e celular, com registro e correção em 5 × 5 (11 atletas) e 4 × 4 (9 atletas), ambos com rodízio. O pacote de produção local passou na verificação de 254 links internos, migrações e provisionamento de administrador. Os critérios de conclusão foram atendidos localmente.

**Validação remota e aprovação final** — o commit b475656 foi publicado na branch main. O [GitHub Actions — execução nº 3](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/50561500823) concluiu com sucesso em 20 de dezembro de 2026 (UTC), com instalação reproduzível, migrações, lint, TypeScript, 13 testes Vitest e 8 testes Playwright aprovados no Linux. O pacote da API passou pela verificação de 253 links internos e pelas migrações, e os artefatos web-public, web-admin e api-linux-x64 foram publicados. Com a aprovação independente do QA e a validação do CI, a Etapa 2 está concluída e liberada para a Etapa 3.

## Etapa 3 — Primeira versão pública e implantação

- [x] Implementar o site público sem login, com início, escalações confirmadas ou alterações divulgadas, histórico de partidas e perfis de jogadores.
- [x] Exibir rankings de gols, vitórias, assistências, partidas, melhor sequência de vitórias, média de gols por jogo e evolução no rating. Mostrar empates, derrotas, rating e situação provisória nos perfis e indicar a fase de calibração.
- [x] Exibir as ações públicas de informação sobre a fórmula de rating e da força das equipes, usando os critérios e componentes efetivamente calculados.
- [x] Aplicar os controles de acesso da API e testar a separação entre os dois domínios.
- [x] Validar a usabilidade do registro pós-partida e das consultas em celulares.
- [x] Configurar o build Linux x86-64, o runtime dedicado e o serviço systemd, preservando o sistema existente na VPS.
- [x] Configurar o Caddy, os dois domínios e HTTPS, após o registro do domínio pelo responsável.
- [x] Configurar armazenamento persistente e backups locais, disponibilizar a cópia externa manual e validar a restauração em ambiente separado.
- [x] Medir memória e espaço em disco durante os fluxos principais antes de liberar a aplicação.
- [x] Publicar a primeira versão operacional.

**Marco de lançamento inicial** — o sistema deverá estar disponível, idealmente até a primeira rodada de 2027, com a gestão capaz de registrar os dados e atualizar o rating individual e as forças das equipes manuais. O sorteio automático será liberado posteriormente. Caso uma partida ocorra antes da publicação, seu lançamento retroativo permitirá incluí-la na temporada e na coleta.

**Resultado da implementação** — site público responsivo com painel inicial, escalações confirmadas e alterações de data e situação, histórico de resultados e composições planejadas e efetivas, perfis e sete rankings básicos por temporada ou por todo o histórico. O rating histórico corresponde ao período selecionado, o atual permanece contínuo e o cálculo considera somente participações efetivas em partidas finalizadas. As fórmulas e os componentes das forças são apresentados com os parâmetros do modelo. A API pública usa contratos específicos, sem dados administrativos ou resultados em preparação. Troféus, retrospectiva completa e sorteio inteligente permanecem previstos nas etapas seguintes.

**Preparação operacional** — os arquivos de configuração Caddy e systemd, o timer de backup diário e o script de ativação com migração, health check e recuperação estão em [deploy](./deploy/README.md). O backup consistente inclui fotografias e autenticação, com verificação de integridade e restauração em banco isolado. A configuração na Oracle, a cópia externa diária, as medições na VPS e a validação dos dois endereços HTTPS ainda serão executadas.

**Revisão QA independente** — o QA identificou e revalidou correções na espera pelo backup antes da ativação, parada segura e verificação da API no rollback, consulta inicial abrangendo temporadas, rótulos de ano, transparência da normalização do rating, cancelamento retroativo e histórico de remarcação e recálculo. Os quatro testes focados foram aprovados pelo QA e não há achados de código pendentes. A aprovação operacional depende da evidência de publicação.

**Validação local** — instalação com lockfile congelado, migrações, lint, TypeScript, 17 testes Vitest e 8 testes Playwright aprovados após as correções QA. Os fluxos de 5 × 5 e 4 × 4 com rodízio foram verificados em desktop e celular, incluindo consulta pública da escalação, resultado corrigido, ranking e perfil. O pacote local da API passou pela verificação dos 254 links internos, migração e backup com verificação de integridade. A sintaxe do script de ativação foi validada.

**Validação remota** — o commit `25e929c` foi publicado na branch `main`. O [GitHub Actions — execução nº 5](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/50576896656) concluiu com sucesso em 20 de dezembro de 2026 (UTC), incluindo a suíte completa no Linux, a preparação do pacote de API, migração, backup, verificação de integridade e publicação dos três artefatos `web-public`, `web-admin` e `api-linux-x64`.

**Medição preliminar local** — usando o pacote Windows e um banco sintético com 11 atletas, a memória residente foi de 215,7 MiB em repouso e 233,6 MiB após 20 prévias de escalação, finalização, correção e 100 consultas públicas consecutivas. O conjunto SQLite (banco, WAL e SHM) utilizou cerca de 410,2 KiB durante os fluxos. A medição na VPS continua pendente; os valores locais servem de referência.

**Situação operacional em 20 de dezembro de 2026 (UTC)** — os dois nomes pretendidos retornaram NXDOMAIN na consulta DNS, e o RDAP do Registro.br respondeu HTTP 404 para o domínio principal. O responsável confirmou que o registro do domínio ocorrerá futuramente e autorizou a preparação da VPS sem exposição externa. A versão `25e929c` foi ativada internamente com Node.js 24.22.3 em runtime dedicado e API vinculada exclusivamente a `127.0.0.1:3137`. A aplicação MyFinances e seu túnel permaneceram ativos, com a mesma resposta HTTP local observada antes da intervenção. O timer de backup local foi instalado e executado com sucesso. A configuração Caddy, DNS, HTTPS e a publicação externa serão realizadas após o registro do domínio.

**Backup externo manual** — por decisão do responsável, o armazenamento externo será manual. A gestão oferece download autenticado de uma cópia consistente e transportável como arquivo SQLite único, confirmação explícita do armazenamento externo e lembrete quando não houver confirmação ou ela tiver mais de 30 dias. A migração preserva os dados existentes. O [procedimento de recuperação](./deploy/README.md#recuperação-em-uma-vps-nova) permite recuperar a aplicação a partir da cópia externa e do código versionado mesmo se a VPS original for perdida.

**QA complementar** — o QA independente aprovou a autenticação e o isolamento do download, a confirmação e o prazo do alerta, a migração de um banco anterior, a recuperação com novo segredo de sessão, a portabilidade em arquivo único e a limpeza após interrupção do download. Os seis testes focados e as verificações adicionais passaram. A suíte local completa foi aprovada novamente, com 19 testes Vitest e 8 Playwright.

**Validação remota e ativação interna** — o commit `412574c` teve aprovação no [GitHub Actions — execução nº 7](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/50578141635). Os três artefatos Linux tiveram seus hashes SHA-256 conferidos localmente e na VPS. A versão foi ativada em 20 de dezembro de 2026 às 03:59 UTC, com a cópia pré-migração preservada e a versão anterior disponível para recuperação. A API respondeu ao health check e à consulta pública pelo loopback; o download administrativo retornou HTTP 401 sem sessão e 403 no Host público. A API e o timer ficaram ativos e habilitados para reinicialização. Nenhuma porta externa foi aberta.

**Restauração validada na VPS** — o backup local foi executado com sucesso. Em uma cópia isolada do banco, foram registrados 11 atletas sintéticos e uma partida, com confirmação, finalização e correção. O backup manual foi baixado, transferido para o computador do responsável, teve o SHA-256 conferido e retornou à VPS para restauração em outro banco isolado. A conta administrativa entrou com novo segredo de sessão, e foram recuperados os 11 atletas, a foto, a partida com placar 1 × 0, os gols, assistências e avaliações. As cópias sintéticas foram descartadas após a validação. O banco operacional permaneceu sem registros de teste.

**Medição na infraestrutura real** — antes da implantação, havia 556 MiB de RAM disponível e 37 GiB livres em disco. Na instância isolada, o RSS passou de 129,2 MiB em repouso a 145,3 MiB após 20 prévias, finalização, correção, 100 consultas públicas e download do backup, com pico de RSS de 163,2 MiB. O SQLite em exercício, com WAL e SHM, utilizou 393,5 KiB. Durante os testes simultâneos com a API operacional, a menor memória disponível medida foi 396,7 MiB. Após a limpeza, a VPS apresentou 543 MiB disponíveis e 36 GiB livres, com runtime dedicado de 208 MiB, duas versões da aplicação de 296 MiB em conjunto, dados de 144 KiB e backups de 328 KiB. As medições não indicaram necessidade de configurar swap nesta preparação.

**Preservação do sistema existente** — os serviços MyFinances e seu túnel continuaram ativos com os mesmos PIDs observados antes da implantação, mantendo a resposta HTTP local 403 na interface protegida. A API IDG permaneceu vinculada exclusivamente a `127.0.0.1:3137`.

**Pendências para aprovação final da Etapa 3** — o responsável registrará o domínio futuramente. Nessa ocasião, será feita a configuração do Caddy, DNS e HTTPS, o provisionamento da conta administrativa operacional e a verificação dos dois endereços públicos. A aplicação, os backups e a restauração foram aprovados no ambiente interno. A etapa permanece aberta até a publicação externa.

**Atualização operacional em 22 de dezembro de 2026 (horário de Brasília)** - o domínio `inimigosdogol.com.br` foi confirmado como registrado, com vencimento em 22/12/2027. Com autorização do responsável, o modo DNS avançado e os registros A de `inimigosdogol.com.br` e `gestao.inimigosdogol.com.br`, ambos para `163.176.244.14`, foram salvos e conferidos no painel do Registro.br às 20h57. A propagação externa ainda não foi validada. Diagnóstico SSH executado pelo responsável confirmou a versão `54af220` ativa, API saudável, backup agendado e serviços MyFinances ativos; portas 80/443 sem processos em escuta e Caddy inativo. O acesso SSH direto do ambiente de desenvolvimento foi bloqueado. A preparação do Caddy e da conta administrativa foi encaminhada ao responsável; Caddy, ingresso 80/443, HTTPS e testes públicos continuam pendentes de confirmação.

**Avanço operacional em 22 de dezembro de 2026 (horário de Brasília)** - a versão `d85ddd9`, incluindo placar ao vivo e senha administrativa mínima de oito caracteres, foi aprovada pelo [GitHub Actions nº 51204659044](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/51204659044), transferida com verificação SHA-256 e ativada na VPS após backup e validação da migração em cópia isolada. A API respondeu com sucesso, a conta administrativa foi criada, o Caddy foi instalado e validado, e MyFinances permaneceu operacional. Com autorização do responsável, o firewall local recebeu apenas as duas regras TCP IPv4 de ingresso 80 e 443, persistidas por uma unidade própria. O painel Oracle confirmou que ambas as portas já estavam autorizadas pela lista de segurança existente; nenhuma regra Oracle foi alterada. As consultas DNS públicas do Google ainda não retornavam os registros A às 21h23; a ativação HTTPS e a validação externa continuam pendentes.

**Avanço às 23h10 de 22/12/2026 (Brasília)** - os dois registros A públicos foram confirmados pelo resolvedor Google DNS para `163.176.244.14`. A saída da ativação confirma Caddy habilitado, HTTPS válido em ambos os domínios na VPS, segregação de rotas e MyFinances preservado. O teste externo inicial no Windows retornou falha de resolução DNS, e a confirmação externa independente permanece pendente; foi preparado `Verificar publicacao.cmd` para atualizar o cache local e testar HTTPS com e sem resolução explícita, sem desabilitar a validação de certificados.

**Publicação externa confirmada em 22/12/2026, às 23h20 (Brasília)** - os dois nomes resolveram para `163.176.244.14` pelo resolvedor padrão do Windows. Os quatro testes externos HTTPS (resolução DNS normal e explícita para ambos os domínios) retornaram `{"status":"ok"}` e código de saída 0, com validação dos certificados. A página pública abriu no Chrome e carregou os dados reais da API (temporada 2027, nenhuma partida finalizada). A publicação operacional está concluída; resta conferir visualmente o painel de gestão no navegador e o login com a conta do responsável. O Chrome ainda retornava NXDOMAIN para a gestão, embora sua API esteja acessível externamente. Não foi necessário alterar DNS ou reiniciar serviços.

**Confirmação final da publicação (22/12/2026, horário de Brasília)** - o responsável confirmou que o painel `https://gestao.inimigosdogol.com.br` também passou a abrir após a atualização do cache DNS do Chrome. Os dois sites estão acessíveis externamente em HTTPS, e a Etapa 3 de publicação operacional está concluída. A autenticação da conta administrativa foi validada na suíte de testes, a conta operacional foi provisionada e o responsável confirmou o sucesso do login no ambiente de produção.

## Etapa 4 — Estatísticas completas, troféus e retrospectiva

Estas funcionalidades utilizam os dados coletados desde o lançamento inicial e poderão ser entregues durante a coleta semanal. A classificação dos troféus Craque e Revelação depende do motor inicial de rating concluído na etapa 2.

- [x] Completar indicadores individuais, aproveitamento, médias, saldos, sequências e evolução.
- [x] Implementar classificação e estatísticas específicas de goleiros.
- [x] Aplicar os critérios distintos para atuações completas e parciais no gol, partidas disputadas na linha, elegibilidade mínima e falta de amostra.
- [x] Implementar estatísticas de duplas e confrontos diretos.
- [x] Implementar os 18 troféus simbólicos, respectivos rankings, elegibilidade e primeiros lugares compartilhados.
- [x] Implementar a configuração de divulgação na área de gestão, desabilitada por padrão, aplicando-a também na API pública.
- [x] Exibir os critérios de cada troféu e dos indicadores relevantes por meio de ações de informação.
- [x] Implementar a retrospectiva individual e o histórico por temporada, respeitando a visibilidade dos troféus.

**Critério de conclusão** — as classificações são recalculáveis a partir das partidas finalizadas e os troféus são consultáveis exclusivamente na gestão enquanto a divulgação pública estiver desabilitada.

**Autorização de início** — em 20 de dezembro de 2026, o responsável autorizou iniciar a Etapa 4 e implantá-la no ambiente interno da Oracle. As Etapas 1 e 2 estão concluídas e aprovadas pelo QA e CI. A Etapa 3 tem QA, CI, implantação interna, medição e restauração aprovados; continua aberta pela pendência de domínio registrado, Caddy, HTTPS e publicação externa.

**Resultado da implementação** — cálculo centralizado das estatísticas a partir das partidas efetivamente finalizadas, com filtros anuais e histórico completo, indicadores de linha e gol, duplas e confrontos pela equipe de referência, gráficos de evolução do rating e retrospectiva anual. Os 18 rankings seguem as amostras mínimas, valores sem arredondamento para empate e referência de abertura ajustada ao fim do período provisório para Revelação. A configuração já existente controla as consultas públicas, com divulgação inicialmente desabilitada, e mantém o cálculo disponível na gestão. Os indicadores exclusivos dos troféus ficam no domínio de negócio. O esquema SQLite e o motor de rating permanecem compatíveis com os dados anteriores.

**Revisão QA independente** — aprovadas as correções dos achados de exposição de métricas exclusivas de troféus e identificação da temporada nos cabeçalhos. Os seis testes focados foram aprovados na revalidação, abrangendo elegibilidade, empates, troca de equipe, gol do prejuízo, goleiros parciais, cancelamento, correção retroativa e autorização. Nenhum bloqueio de código pendente.

**Validação local** — instalação reproduzível com lockfile congelado, migrações, lint, TypeScript, builds, 22 testes Vitest e 8 testes Playwright aprovados, incluindo interface em desktop e celular, ativação e revogação da visibilidade, backups, restauração e preservação do rating. O gráfico de evolução é carregado sob demanda. O critério de conclusão foi atendido localmente, sujeito à aprovação remota e operacional.

**Validação remota** — o commit `3c3e3c5` foi publicado na branch `main`. O [GitHub Actions — execução nº 9](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/50580831918) concluiu com sucesso em 20 de dezembro de 2026 (UTC), incluindo a instalação reproduzível, migrações, lint, TypeScript, 22 testes Vitest, 8 testes Playwright, builds e pacote Linux com verificação de integridade. Os três artefatos foram conferidos por SHA-256 na VPS antes da instalação.

**Implantação e restauração na VPS** — a versão `3c3e3c5610d0318353267cd9641df6efc911adcb` foi ativada internamente em 20 de dezembro de 2026 às 04:33 UTC. A validação prévia utilizou uma cópia isolada do banco operacional com 15 partidas sintéticas, correção para 14, 18 troféus, alternância autenticada da visibilidade, 100 consultas e backup restaurado com integridade aprovada. O RSS isolado foi de 170,6 MiB, com pico de 170,8 MiB. As tabelas de jogadores, partidas, participações, ratings, temporadas, configurações e autenticação foram comparadas com o backup pré-implantação e não apresentaram diferenças. O banco operacional continuou sem dados esportivos sintéticos, a configuração permaneceu desabilitada e a versão anterior continuou disponível para recuperação. A API respondeu ao health check e à consulta pública pelo loopback, os troféus públicos desabilitados retornaram 404, as consultas de gestão sem sessão retornaram 401 e as consultas de gestão no Host público retornaram 403. O backup diário executou com sucesso. A API e o timer permaneceram ativos e habilitados, com API restrita a `127.0.0.1:3137`. Após a ativação, havia 485 MiB de memória disponível e 36 GiB livres em disco. MyFinances e seu túnel mantiveram os PIDs existentes e a resposta HTTP 403 observada antes da intervenção.

**Aprovação final** — o QA independente revisou a implementação e as evidências locais, remotas e operacionais, aprovando a Etapa 4 em 20 de dezembro de 2026. Os critérios de conclusão estão atendidos no ambiente interno autorizado. A publicação externa da Etapa 3 continua pendente até o registro do domínio, configuração de Caddy e HTTPS e validação dos dois endereços públicos.

## Etapa 5 — Coleta, calibração e escalação inteligente

A implementação da sugestão automática ocorrerá nesta etapa, com dados artificiais em ambiente de teste e testes automatizados enquanto a amostra real estiver sendo coletada. A liberação da sugestão automática em produção dependerá da coleta de dez partidas reais finalizadas. O rating inicial já deverá estar operacional para as escalações manuais desde a etapa 2.

- [x] Implementar o algoritmo de sugestão, as posições preferenciais opcionais, a compensação para goleiros de aluguel, bloqueios e geração de novas combinações.
- [x] Garantir a montagem manual e a sugestão automática para partidas com oito a quatorze participantes, incluindo goleiros, com até dois reservas por equipe. Informar quando a quantidade de participantes, o formato ou os bloqueios inviabilizarem uma escalação, mantendo disponíveis a montagem manual e a alteração dos parâmetros da partida.
- [x] Testar equipes equilibradas com todos os totais de oito a quatorze participantes (4 × 4 de oito a doze e 5 × 5 de dez a quatorze), incluindo o cenário habitual de doze jogadores com um reserva por equipe, o de quatorze com dois reservas por equipe, os totais ímpares, convidados, jogadores provisórios, goleiros diferentes e equipes editadas.
- [x] Validar a confirmação e a finalização das partidas com as quantidades previstas, a exibição dos reservas na quadra e a participação dos atletas do rodízio no rating e nas estatísticas.
- [ ] Registrar pelo menos dez partidas efetivamente realizadas e finalizadas na coleta inicial, excluindo cancelamentos e semanas sem futebol.
- [ ] Validar e calibrar os parâmetros com as partidas reais, comparando as forças estimadas com os resultados observados.
- [ ] Reprocessar o histórico que for impactado pelos ajustes de calibração, registrar a versão do modelo e atualizar as explicações públicas de suas fórmulas.
- [x] Validar o bloqueio de novas sugestões caso uma correção reduza o histórico para menos de dez partidas válidas.
- [ ] Liberar o sorteio inteligente para as rodadas seguintes.

**Marco de escalação inteligente** — após dez partidas válidas e verificação do modelo, o sistema passará a sugerir times e permitirá continuar editando e recalculando as equipes livremente.

**Autorização de início** — em 20 de dezembro de 2026, o responsável autorizou implementar a Etapa 5 e implantá-la internamente na VPS Oracle. A Etapa 0 e as Etapas 1 e 2 estão concluídas, e a Etapa 4 está aprovada por QA, CI e validação interna. A Etapa 3 permanece aberta pela pendência de domínio, Caddy, HTTPS e publicação externa.

**Resultado da implementação** — a sugestão enumera as partições válidas com distribuição equilibrada do rodízio, bloqueios e configuração do gol. Minimiza a diferença de força usando o cálculo compartilhado com a edição manual e utiliza as posições preferenciais como critério secundário. Pode distribuir automaticamente até dois goleiros de aluguel, usar goleiros definidos pelo administrador e solicitar uma nova combinação. A quadra e a confirmação preservam a edição livre, com indicação de posições e limites do formato. As trocas efetivas de equipe preservam a participação única de cada atleta.

**Modelo 1.1.0** — mantém os pesos e referências da fórmula inicial. Após dez partidas no histórico cronológico, o rating inicial de novatos utiliza a média dos atletas ativos com cinco participações na função em questão, com referência de 50,00 quando a amostra dessa função for insuficiente. Os participantes em retorno conservam seu rating. A coorte considerada na estreia é registrada junto ao snapshot para reprocessamentos, e as publicações históricas preservam seus valores e parâmetros originais. As explicações apresentam a regra de inicialização e a gestão disponibiliza a amostra cronológica, a diferença de força, a expectativa e o resultado observado.

**Liberação condicionada** — o endpoint de sorteio exige sessão administrativa, dez partidas reais finalizadas até a data corrente e dez anteriores à escalação, além da aprovação explícita da versão do modelo. O procedimento está em [deploy](./deploy/README.md#7-aprovação-da-calibração). A aprovação em testes usa exclusivamente bancos isolados com dados artificiais. A coleta real, a calibração, eventual reprocessamento decorrente de ajustes de parâmetros e a liberação em produção permanecem pendentes.

**QA independente** — a revisão identificou a necessidade de permitir vínculos efetivos adicionais decorrentes da troca de equipe, preservar o rating de novatos e inativos, apresentar o mesmo rating inicial no ranking público e sinalizar a distribuição inválida na prévia. As correções foram revalidadas com 29 testes focados e provas adicionais em SQLite isolado, inclusive troca com 14 atletas e bloqueio pela data de corte anterior à décima partida. O QA aprovou a implementação técnica sem bloqueios de código.

**Validação local** — lint, TypeScript, 35 testes Vitest, builds e 8 testes Playwright aprovados, com o fluxo de sorteio, bloqueios, nova combinação e edição manual incluído em desktop e celular. Os testes de backup e restauração passaram com acesso à criação de hard links do Windows. A validação operacional sintética local também aprovou os dez casos de formato e quantidade, a correção para nove partidas, a autenticação, 100 consultas públicas e a restauração do backup.

**Validação remota** — o commit `66541404f733088b91bbfe7e04931fd43f642ba6` foi publicado na branch `main`. O [GitHub Actions — execução nº 11](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/50638927166) concluiu com sucesso em 20 de dezembro de 2026 (UTC), com instalação reproduzível, migrações, lint, verificação TypeScript, 35 testes Vitest, 8 testes Playwright, builds, pacote Linux x86-64, backup e verificação de integridade. Os três artefatos publicados tiveram seus hashes SHA-256 conferidos na VPS.

**Implantação e restauração na VPS Oracle** — a versão `6654140` foi ativada internamente em 20 de dezembro de 2026 às 14:46 UTC. Antes da ativação, os artefatos Linux foram exercitados em uma cópia isolada do banco, com dez partidas sintéticas, sugestões nos dez casos de formato e quantidade, bloqueios, novas combinações, correção para nove partidas, 100 consultas, autenticação e backup restaurado com integridade aprovada. O RSS do processo isolado foi de 174,2 MiB, com pico de 174,2 MiB. A cópia de teste foi eliminada. O backup pré-implantação foi preservado, a versão anterior permaneceu disponível e a comparação das onze tabelas de dados esportivos, configuração e autenticação apresentou igualdade integral. A API respondeu ao health check e à consulta pública com o modelo 1.1.0, zero partidas e sorteio indisponível. Calibração, sorteio e backup permaneceram protegidos por autorização administrativa. O backup diário executou com sucesso, e API e timer ficaram ativos e habilitados. A API permanece no loopback `127.0.0.1:3137`. O MyFinances e seu túnel preservaram os PIDs e a resposta HTTP 403 observada antes da intervenção. Após a ativação havia 480 MiB de RAM disponível e 36 GiB de disco livre.

**Aprovação técnica e operacional interna** — em 20 de dezembro de 2026, o QA independente confirmou o sucesso do CI, a correspondência dos três artefatos ao SHA implantado e as evidências de implantação, isolamento, proteção, preservação e recuperação. O escopo técnico aplicável da Etapa 5 foi aprovado sem bloqueios pendentes.

**Pendências para conclusão da Etapa 5** — Após a coleta de pelo menos dez partidas reais válidas, a gestão deverá validar a calibração e registrar a aprovação do modelo para liberar o sorteio. Se os parâmetros mudarem, será preciso reprocessar o histórico afetado e atualizar as explicações públicas.

### Publicação do modelo 1.2.1 em 23 de dezembro de 2026

O commit `34846a3948bdacbe0fb0775dd107100c9297f184` entrou em produção na VPS Oracle às 21h30 UTC. O [GitHub Actions](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/51441742037) aprovou o build Linux. Os hashes SHA-256 dos três artefatos instalados correspondem aos do CI. A suíte local passou nos 55 testes Vitest e 10 testes Playwright. O QA independente aprovou as quatro correções e validou 160 cenários de escalação com goleiros de aluguel e 48 rejeições de entradas inválidas.

Antes da publicação, foram verificados os backups `daily-20261223T212455Z.sqlite` e `pre-deploy-20261223T213031Z-34846a3948bdacbe0fb0775dd107100c9297f184.sqlite` em `/var/backups/inimigos-do-gol/`. As 11 tabelas de produção coincidiram com a cópia da ativação. Em restauração isolada na VPS, passaram os testes de autenticação, dez partidas sintéticas, sorteios 4 × 4 e 5 × 5, bloqueios, novas combinações, correção para nove partidas, 100 consultas e restauração de um novo backup. A cópia temporária foi removida.

Os dois domínios responderam por HTTPS. Foram validados o ranking, a explicação do modelo, as páginas de jogadores, escalação e partidas e a tela de login em desktop e celular emulados. A API e o timer de backup ficaram ativos e habilitados. O Caddy, o MyFinances e seu túnel permaneceram ativos. O banco manteve 17 jogadores, três administradores e zero partidas. O sorteio permanece em calibração até a coleta de dez partidas reais e a aprovação do modelo.

### Publicação dos cards de escalação e do painel de calibração em 23 de dezembro de 2026

A VPS ativou o commit `fdd0d2faea8f3be5ffb9cd8397219503ab65b949` às 23h04 UTC. O [GitHub Actions](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/51458536779) aprovou a compilação e os hashes SHA-256 dos três pacotes instalados conferiram com os do CI. O QA independente revisou os cards e o painel. Após as correções, passaram os 62 testes Vitest e os 10 testes Playwright, com cobertura de computador e celular.

Os backups `daily-20261223T225914Z.sqlite` e `pre-deploy-20261223T230453Z-fdd0d2faea8f3be5ffb9cd8397219503ab65b949.sqlite` foram verificados na VPS. As 11 tabelas de produção coincidiram com a cópia anterior à ativação. O banco preservou 17 jogadores, três administradores e zero partidas. O sorteio inteligente segue bloqueado até a revisão de dez partidas reais válidas e a aprovação administrativa do modelo 1.2.1.

Em uma restauração isolada na VPS, a API autenticada retornou os seis indicadores e cinco cenários de goleiro após dez partidas sintéticas. Passaram os testes de sorteio em dez combinações de formato e quantidade de jogadores, bloqueios, correção para nove partidas, 100 consultas e nova restauração. O processo de teste atingiu 179,5 MiB de memória residente. A cópia temporária foi removida.

Em produção, o Chromium validou por HTTPS a página inicial, a escalação pública e o login nas rotas de escalação e configurações da gestão, em computador e celular emulado. A API, o agendamento de backups, o Caddy e os serviços do MyFinances permaneceram ativos. Ao final havia 471 MiB de memória disponível e 35 GiB livres em disco. A confirmação de uma cópia externa do banco segue pendente em Gestão → Configurações → Backup manual.

### Correções e publicação na VPS em 29 de dezembro de 2026

Às 16h12 UTC (13h12 de Brasília), a VPS Oracle passou da versão `85aa371` para o [commit `776a2a5`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/776a2a5c3703bcaead74a91c0959b09e091b9608) da branch `main`. Os hashes SHA-256 dos pacotes da API, do site público e da gestão conferiram com os da [execução nº 22 do GitHub Actions](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52559609287).

| Correção | Comportamento em produção |
|---|---|
| Remarcação | Se os gols, as assistências ou os gols contra mudarem após a consulta do placar, a gestão exige nova confirmação antes de apagar os lançamentos. |
| Escalação em preparação | A gestão identifica o jogador e a equipe de origem e impede salvar um rascunho que deixe lançamentos ao vivo fora da escalação. |
| Salvamento da partida | Os campos e os cards ficam bloqueados até a resposta do servidor para evitar a perda de alterações durante a gravação. |
| Edição simultânea de jogadores | A API rejeita uma revisão desatualizada com HTTP 409. O formulário conserva a edição local e oferece **Reabrir cadastro salvo**. |
| Publicação e reversão | Durante a ativação, a nova API bloqueia a gestão e a autenticação com HTTP 503. O script encerra a possibilidade de restauração automática do banco antes de liberar as gravações. |

**Testes** — O CI aprovou lint, TypeScript, builds, 76 testes Vitest e 12 testes Playwright. O teste de ativação simulou uma publicação bem-sucedida e quatro falhas envolvendo a migração, a saúde da API, o bloqueio da gestão e o agendamento de backups.

**Banco de dados** — A migração `0008_player_revision` passou primeiro em uma cópia isolada. Antes de atualizar a produção, o script criou e verificou o backup `pre-deploy-20261229T161202Z-776a2a5c3703bcaead74a91c0959b09e091b9608.sqlite`. Após a ativação, as verificações de integridade e chaves estrangeiras passaram. Os dados esportivos, as contas e as configurações coincidiram com o backup. O banco manteve 17 jogadores, todos com revisão inicial zero, três administradores e nenhuma partida.

**Verificação em produção** — O Chromium carregou o [ranking público](https://inimigosdogol.com.br/ranking) e a [tela de login da gestão](https://gestao.inimigosdogol.com.br/partidas) por HTTPS em computador e celular emulado. A API e o agendamento de backups ficaram ativos e habilitados. O Caddy, o MyFinances e seu túnel continuaram ativos.

### Publicação das correções QA-01 a QA-04 na VPS Oracle

Em 29 de dezembro de 2026, às 18h51 UTC (15h51 de Brasília), a VPS Oracle passou de `c15dc6c` para o [commit `ced3a7b`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/ced3a7b91745d77d4de375a64eeca75626cf3a2a) da branch `main`. A [execução nº 25 do GitHub Actions](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52589244597) concluiu as 22 etapas com sucesso, incluindo lint, TypeScript, 101 testes Vitest, 12 testes Playwright, builds e testes de publicação e reversão. Os hashes SHA-256 dos pacotes da API Linux, do site público e da gestão conferiram com o manifesto do CI, tanto no computador local quanto na VPS.

**Migração e backups** — A migração `0010_historical_lineups` passou primeiro em uma cópia isolada do banco. A ativação gerou o backup `pre-deploy-20261229T185102Z-ced3a7b91745d77d4de375a64eeca75626cf3a2a.sqlite`. Após a publicação, o serviço de backup gerou `daily-20261229T185127Z.sqlite`. O banco de produção e as duas cópias passaram nas verificações de integridade e chaves estrangeiras. Os dados das colunas preexistentes coincidiram nas 13 tabelas comparadas. A produção manteve 17 jogadores, três administradores e nenhuma partida.

**Validação em produção** — O Chromium verificou o [site público](https://inimigosdogol.com.br) e a [tela de login da gestão](https://gestao.inimigosdogol.com.br/partidas) por HTTPS em computador e celular emulado. O HTML e os arquivos de entrada servidos pelos dois sites coincidiram com os pacotes do CI. Passaram os testes de redirecionamento, navegação, separação dos domínios e bloqueio do acesso administrativo sem sessão. A única resposta HTTP 503 registrada ocorreu no teste previsto de bloqueio da gestão durante a ativação. A API e o agendamento de backups ficaram ativos e habilitados. O Caddy, o MyFinances e seu túnel mantiveram os mesmos processos.

**Restauração e testes isolados na VPS** — Em uma cópia do backup posterior à publicação, a API instalada passou nos cenários QA-01 a QA-04, login e logout, acesso autenticado às fotos, dez partidas sintéticas, dez combinações de formato e quantidade de jogadores, nova sugestão e bloqueios. Após a correção para nove partidas, o sorteio voltou a ficar indisponível. Também passaram 100 consultas públicas e a restauração de um novo backup. As cópias de teste foram removidas. A produção permaneceu sem dados sintéticos e com o sorteio em calibração.

### Publicação na VPS Oracle em 30 de dezembro de 2026

O [CI nº 27](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52675952886) aprovou o [commit `e4cc79b`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/e4cc79b62a2b39a60e89b9c80942447cc799d456) da `main`. Os hashes SHA-256 dos pacotes da API Linux, do site e da gestão coincidiram com o manifesto. Após o teste da migração em uma cópia isolada, a VPS substituiu `ced3a7b` às 04h10 UTC. O MyFinances permaneceu ativo.

**Dados e recuperação** — O banco de produção e as cópias `pre-deploy-20261230T041006Z-e4cc79b62a2b39a60e89b9c80942447cc799d456.sqlite` e `daily-20261230T041103Z.sqlite` passaram em `verify-restore` com três administradores, 17 jogadores e nenhuma partida. Os dados de todas as colunas preexistentes coincidiram nas 13 tabelas comparadas. O agendamento diário está ativo. A gestão ainda não registra confirmação manual de backup externo.

**QA automatizado aprovado** — O Chromium validou oito páginas em cada perfil, desktop e celular emulado, incluindo o acesso à gestão. O HTML e os arquivos de entrada servidos por HTTPS coincidiram com os pacotes do CI. A API respeitou a separação dos domínios e bloqueou os acessos administrativos sem sessão.

Em uma cópia descartável do backup posterior à publicação, repetir o cadastro com a mesma chave retornou o mesmo jogador. Alterar os dados e reutilizar a chave gerou HTTP 409. Também passaram login e logout, proteção das fotos, dez partidas sintéticas, sorteio e bloqueio após correção para nove partidas, 100 consultas públicas e restauração. O teste atingiu 149,1 MiB de memória no pico. A cópia foi removida e o inventário de produção foi conferido novamente.

### Publicação das correções em 30 de dezembro de 2026

O [CI nº 29](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52689612883) aprovou o [commit `65f7279`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/65f72795f14c89db8be865856e7065048dff593b). Os hashes SHA-256 da API Linux, do site público e da gestão coincidiram com o manifesto. A migração `0012_match_roster_and_estimates` passou primeiro em uma cópia isolada. A VPS substituiu `e4cc79b` às 05h54 UTC.

**Dados e recuperação** — O banco e as cópias `pre-deploy-20261230T055427Z-65f72795f14c89db8be865856e7065048dff593b.sqlite` e `daily-20261230T055455Z.sqlite` passaram em `verify-restore` com três administradores, 17 jogadores e nenhuma partida. Os valores das colunas preexistentes coincidiram nas 14 tabelas comparadas. A nova tabela registrou 17 estimativas. O backup diário está ativo. A gestão ainda não registra confirmação de cópia externa.

**QA automatizado em produção** — O Chromium aprovou 20 navegações por HTTPS em computador e celular emulado, incluindo as rotas diretas da gestão sem sessão. Os 48 arquivos dos dois sites coincidiram com os pacotes do CI. A API respeitou a separação dos domínios. O único erro HTTP 5xx observado foi o 503 previsto no teste de bloqueio durante a ativação. Caddy, MyFinances e seu túnel mantiveram os mesmos processos.

**QA em restauração isolada** — A API publicada passou nos testes de login, logout, invalidação de sessão, cadastro sem duplicação, prévia de escalação, finalização, correção e consulta pública do resultado. Uma edição com revisão desatualizada recebeu HTTP 409. A cópia descartável foi removida e o inventário de produção foi verificado novamente.

### Publicação das seis correções em 30 de dezembro de 2026

O [CI nº 32](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52761269375) aprovou o [commit `691ac97`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/691ac9729b2ef7d7b681e6c0694dbf64661d8b62) após a [reprodução das seis falhas](docs/regressao-bb66937.md). A VPS Oracle substituiu `65f7279` às 13h44 UTC. Os quatro ZIPs coincidiram com os hashes do GitHub. O manifesto da tentativa 1 identificou os três pacotes instalados. A migração passou primeiro em uma cópia isolada.

**Dados e recuperação** — O banco e os backups `pre-deploy-20261230T134426Z-691ac9729b2ef7d7b681e6c0694dbf64661d8b62.sqlite` e `daily-20261230T134502Z.sqlite` passaram em `verify-restore` com três administradores, 17 jogadores e nenhuma partida. As 17 tabelas das duas cópias coincidiram. O timer diário voltou a ficar ativo. A cópia externa anterior à troca passou na verificação de integridade após descriptografia. A confirmação manual no painel ficou inalterada.

**QA automatizado em produção** — Passaram 20 navegações por HTTPS em computador e celular emulado, a separação dos domínios e a comparação dos 48 arquivos servidos com os pacotes do CI. As rotas da gestão exigiram login. Caddy, MyFinances e o túnel mantiveram os mesmos processos. Após os testes, a API usava 103 MiB de RSS e a VPS tinha 460 MiB de memória disponível e 33 GiB livres em disco.

**QA em restauração isolada** — A API publicada passou em login, repetição do cadastro sem duplicação, prévia, confirmação da escalação, finalização, correção e logout. A edição desatualizada recebeu HTTP 409 e a sessão encerrada recebeu HTTP 401. Em 100 consultas públicas, o placar corrigido e a posição original coincidiram com os valores esperados. O processo de teste atingiu 180,4 MiB de RSS. A cópia foi removida e a saúde e o inventário de produção foram reconferidos.

### Publicação das nove correções em 30 de dezembro de 2026

O [CI nº 35](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52781897283) aprovou o [commit `98950d1`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/98950d137410962593813f9cb8e7d6daae6cdbc3) após a [reprodução das nove falhas](docs/regressao-4e56a40.md). Passaram o `pnpm check` com 143 testes Vitest e 34 testes Playwright e os quatro testes de publicação. Os hashes dos quatro ZIPs coincidiram com os do GitHub. A Oracle conferiu o manifesto da tentativa 1, validou as migrações em uma cópia isolada e substituiu `4e56a40` às 15h40 UTC.

**Dados e recuperação** — O banco e as cópias `pre-deploy-20261230T154043Z-98950d137410962593813f9cb8e7d6daae6cdbc3.sqlite` e `daily-20261230T154142Z.sqlite` passaram em `verify-restore` com três administradores, 17 jogadores e nenhuma partida. As 17 tabelas coincidiram antes e depois da ativação. A cópia externa criptografada já existente apresentou, após descriptografia em memória, o mesmo SHA-256 dos backups diários das 15h39 e 15h41 UTC. A confirmação manual permaneceu inalterada e o agendamento de backup voltou a ficar ativo.

**QA automatizado aprovado em produção** — As 20 navegações por HTTPS em computador e celular emulado passaram. Os 48 arquivos servidos coincidiram com os do CI. A gestão exigiu login e as rotas permaneceram separadas por domínio. A API respondeu à verificação de saúde. Caddy, MyFinances e o túnel mantiveram os mesmos processos. Após os testes, a API usava 132 MiB de RSS e a VPS tinha 465 MiB de memória disponível e 36 GiB livres em disco.

**QA aprovado em restauração isolada** — A API publicada passou nos testes de login, cadastro repetido sem duplicação, prévia, confirmação, finalização, correção e logout. A edição desatualizada recebeu HTTP 409 e o acesso após logout recebeu HTTP 401. As 100 consultas públicas refletiram o placar e o gol corrigidos. O processo de teste atingiu 161 MiB de RSS. A cópia descartável foi removida e o inventário de produção foi reconferido.

### Publicação das oito correções em 30 de dezembro de 2026

O [CI nº 37](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52793092493) aprovou o [commit `6b81564`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/6b8156426855ba202dba7685c8a5ba0f64046d45) na tentativa 1. O [registro das oito regressões](docs/regressao-9472c66.md) documenta as reproduções, os 151 testes Vitest, os 46 testes Playwright e os quatro testes de publicação. Os hashes dos quatro ZIPs coincidiram com os do GitHub. A VPS conferiu o manifesto, ensaiou a migração em uma cópia e ativou a nova versão às 16h41 UTC, substituindo `98950d1`.

**Dados e recuperação** — O backup das 16h37 UTC teve o mesmo SHA-256 do backup das 15h41 UTC, já comparado com a cópia externa na publicação anterior. O banco e os arquivos `pre-deploy-20261230T164143Z-6b8156426855ba202dba7685c8a5ba0f64046d45.sqlite` e `daily-20261230T164209Z.sqlite` passaram em `verify-restore` com três administradores, 17 jogadores e nenhuma partida. A comparação das 17 tabelas encontrou uma única mudança, o registro da migração `0013`. O agendamento diário permaneceu ativo após a troca.

**QA aprovado em produção** — O Chromium concluiu 20 navegações por HTTPS em computador e celular emulado. Os 48 arquivos servidos coincidiram com o CI. A gestão exigiu login, os domínios mantiveram as rotas separadas e a API respondeu à verificação de saúde. Caddy, MyFinances e o túnel mantiveram os mesmos processos. O MyFinances respondeu HTTP 403 antes e depois. Após os testes, a API usava 89,4 MiB de RSS e a VPS tinha 456 MiB de memória disponível e 35 GiB livres em disco.

**QA aprovado em restauração isolada** — A API passou nos testes de login, cadastro repetido sem duplicação, prévia, confirmação, finalização, correção e logout. A edição desatualizada recebeu HTTP 409 e o acesso após logout recebeu HTTP 401. As 100 consultas públicas refletiram o placar e o autor corrigidos e preservaram a posição original. A cópia passou em `verify-restore` com os dados sintéticos. O processo atingiu 162,1 MiB de RSS. A cópia foi descartada e o inventário de produção foi reconferido.

### Publicação de 2090bbb em 30 de dezembro de 2026

O [CI nº 39](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52808555111) bloqueou a publicação de `fd6876b` em duas tentativas. O teste móvel procurava a explicação dos times em uma partida cancelada. O [registro das regressões](docs/regressao-33983f2.md) documenta os nove casos e a reprodução do problema do teste. O [CI nº 40](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52811183751) aprovou o [commit `2090bbb`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/2090bbb7a58994364d46cc3d2b7ad2da740935bd) na primeira tentativa, com 157 testes Vitest, 54 testes Playwright e os quatro testes de publicação. Os hashes dos quatro ZIPs coincidiram com os do GitHub. A Oracle ensaiou a migração em uma cópia e substituiu `6b81564` às 18h25 UTC. O manifesto ativo coincidiu com o da execução 52811183751, tentativa 1.

**Dados e recuperação** — A cópia externa criptografada foi lida em memória e seu SHA-256 coincidiu com o do backup das 16h37 UTC. A única alteração até a cópia das 16h42 foi o registro da migração `0013`. Os backups `daily-20261230T182044Z.sqlite` e `daily-20261230T182523Z.sqlite` tiveram o mesmo hash da cópia das 16h42. As 17 tabelas do backup posterior coincidiram com as de `pre-deploy-20261230T182452Z-2090bbb7a58994364d46cc3d2b7ad2da740935bd.sqlite`. O banco e os três backups desta entrega passaram em `verify-restore` com três administradores, 17 jogadores e nenhuma partida. O agendamento diário permaneceu ativo.

**QA aprovado em produção** — O Chromium concluiu 20 navegações por HTTPS em computador e celular emulado. Os 48 arquivos servidos coincidiram com o CI. A gestão exigiu login e as rotas entre domínios retornaram 404. A API respondeu à verificação de saúde. Caddy, MyFinances e o túnel mantiveram os mesmos processos, com HTTP 403 no MyFinances antes e depois. A API passou de 63,5 para 108,5 MiB de RSS e a memória disponível de 505 para 444 MiB. As versões instaladas passaram de 596 para 745 MiB. Os dados ocuparam 176 KiB e o disco manteve 35 GiB livres.

**QA aprovado em restauração isolada** — A API instalada passou nos testes de login, cadastro repetido sem duplicação, prévia, confirmação, finalização, correção e logout. Uma edição desatualizada recebeu HTTP 409 e o acesso após logout recebeu HTTP 401. As 100 consultas públicas refletiram o placar de 2 × 0 e o autor corrigido. O processo atingiu 183,7 MiB de RSS. A cópia com dados sintéticos passou em `verify-restore` com inventário `a4-j25-p1` e foi descartada. A nova verificação de produção confirmou `a3-j17-p0`.

### Publicação de a3574dd em 30 de dezembro de 2026

O [registro das sete regressões](docs/regressao-b129470.md) descreve os testes que falharam em `b129470` e passaram no [commit `a3574dd`](https://github.com/LeonardoJMartin/InimigosDoGol/commit/a3574ddbc82228483a3bd848fb847b2ecb4005fa). O [CI nº 42](https://github.com/LeonardoJMartin/InimigosDoGol/actions/runs/52822637521) aprovou a primeira tentativa com 162 testes Vitest, 62 testes Playwright, quatro testes de publicação e validação do pacote Linux. Os hashes dos quatro ZIPs coincidiram com os do GitHub. A Oracle validou as migrações em uma cópia e substituiu `2090bbb` às 19h30 UTC. O manifesto ativo coincidiu com o da execução 52822637521, tentativa 1.

**Dados e recuperação** — O banco e as cópias `daily-20261230T192523Z.sqlite`, `pre-deploy-20261230T193027Z-a3574ddbc82228483a3bd848fb847b2ecb4005fa.sqlite` e `daily-20261230T193124Z.sqlite` passaram em `verify-restore` com três administradores, 17 jogadores e nenhuma partida. Os três backups tiveram o mesmo SHA-256 das cópias das 16h42 e 18h25 UTC. A verificação da cópia externa consta na publicação anterior. O agendamento diário permanece ativo.

**QA aprovado em produção** — Os 48 arquivos dos dois domínios coincidiram com os artefatos do CI. O Chromium concluiu 20 navegações por HTTPS em computador e celular emulado. A gestão exigiu autenticação, as rotas cruzadas retornaram 404 e a API respondeu à verificação de saúde. Caddy, MyFinances e o túnel mantiveram os mesmos processos. O MyFinances respondeu HTTP 403 antes e depois. O RSS da API passou de 75,1 para 96,9 MiB e a memória disponível de 517 para 457 MiB. As versões instaladas passaram de 745 para 894 MiB. Os dados ocuparam 176 KiB e o disco manteve 35 GiB livres.

**QA aprovado em restauração isolada** — A API instalada passou nos testes de login, cadastro repetido sem duplicação, prévia, finalização, correção e logout. Uma edição desatualizada recebeu HTTP 409 e o acesso após logout recebeu HTTP 401. As 100 consultas públicas confirmaram o resultado de 2 × 0 e os dois gols do autor corrigido. O pico de RSS foi de 162,4 MiB. A cópia com dados sintéticos passou na verificação de restauração com inventário `a4-j25-p1` e foi descartada. A nova verificação de produção confirmou `a3-j17-p0`.

## Etapa 6 — Evolução e fechamento anual

- [ ] Acompanhar o equilíbrio das partidas e revisar a qualidade das sugestões ao longo da temporada.
- [ ] Priorizar melhorias de usabilidade identificadas pelos integrantes e pelo administrador.
- [ ] Validar a retrospectiva e a classificação final dos 18 troféus simbólicos no encerramento da temporada.
- [ ] Preservar o histórico de 2027 e habilitar a temporada seguinte mantendo o rating contínuo dos jogadores.

## Princípios de entrega

- O desenvolvimento será conduzido uma etapa por vez. Cada etapa será concluída, testada, validada e registrada no GitHub antes de avançar para a próxima.
- A coleta começa com a versão operacional inicial e não depende da conclusão de todas as telas de estatísticas.
- Cada etapa deverá ser verificável por seus fluxos principais e pelos testes relacionados.
- As classificações devem ser derivadas do histórico real e corrigível das partidas.
- A compilação ocorrerá fora da VPS, e alterações de infraestrutura serão planejadas para preservar a operação do sistema existente.
- O roadmap poderá ser atualizado conforme as datas reais do grupo e o progresso de cada entrega.
