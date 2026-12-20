# Inimigos do Gol — Roadmap de desenvolvimento

**Versão 1.0 — planejamento aprovado para 2027**

O planejamento segue as [regras de negócio](./REGRAS_DE_NEGOCIO.md) e a [arquitetura técnica aprovada](./ARQUITETURA.md). O objetivo prioritário é disponibilizar o registro de partidas para o início da temporada de 2027 e evoluir as demais funcionalidades durante o período de coleta do histórico.

O último encontro de 2026 está previsto para ocorrer na semana de 22 de dezembro, antes da pausa de fim de ano, conforme informado pelo grupo. A temporada regular do sistema começará na primeira partida de 2027. A data exata da retomada dependerá do calendário do futebol.

## Visão geral das entregas

| Etapa | Entrega | Situação |
|---|---|---|
| 0 | Regras de negócio, arquitetura e roadmap revisados | Concluída |
| 1 | Fundação técnica e identidade visual | Concluída e validada por QA e CI |
| 2 | Gestão de jogadores, partidas e motor inicial de rating | Planejada |
| 3 | Primeira versão do site público e publicação | Planejada |
| 4 | Rankings completos, troféus e retrospectiva | Planejada |
| 5 | Calibração e liberação da escalação inteligente | Planejada |
| 6 | Melhorias e fechamento da temporada | Planejada |

A coleta da primeira temporada começará após a publicação da versão operacional, em paralelo com as etapas seguintes. A ativação do sorteio inteligente dependerá de pelo menos dez partidas realizadas e finalizadas, 4 × 4 ou 5 × 5, e da validação do algoritmo. Semanas sem jogo e cancelamentos poderão estender o período de coleta.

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

- [ ] Configurar autenticação administrativa com Better Auth e cadastro público desabilitado.
- [ ] Implementar cadastro, edição, consulta, inativação e reativação de jogadores e goleiros, preservando o histórico.
- [ ] Implementar temporadas anuais e seleção de participantes a partir da lista do WhatsApp.
- [ ] Criar a escalação manual nos formatos 5 × 5 e 4 × 4, com jogadores em rodízio, inclusão de convidados e configuração do goleiro de cada equipe.
- [ ] Permitir escalação em preparação, validar as vagas exigidas e os participantes únicos antes de confirmar a composição.
- [ ] Permitir cancelamento de partidas com motivo opcional, remarcação de datas e semanas sem futebol, garantindo que as partidas não realizadas fiquem fora das estatísticas.
- [ ] Preservar a diferença entre a escalação divulgada e a composição efetiva, registrando ausências, participação real e trocas excepcionais de equipe.
- [ ] Implementar formulário de partida para placar, gols, assistências opcionais e gols contra.
- [ ] Registrar informações opcionais do goleiro em revezamento, distinguindo atuação completa e parcial.
- [ ] Validar a composição e o formato efetivos, a correspondência entre placar e gols, os participantes associados a cada evento e os demais dados necessários antes de finalizar, inclusive no lançamento retroativo.
- [ ] Permitir lançamento retroativo, finalização e correções posteriores de forma transacional, com reprocessamento do histórico quando necessário.
- [ ] Implementar e testar a fórmula inicial de rating individual com os pesos acordados, prazo provisório e parâmetros versionados. Considerar as modalidades de goleiro e a avaliação do desempenho recente.
- [ ] Implementar a força das equipes (75% linha, 25% goleiro), os jogadores em rodízio com peso igual, o recálculo imediato durante a edição manual e a indicação de dados insuficientes.
- [ ] Armazenar ratings individuais anteriores e posteriores à partida e os valores históricos das composições, permitindo recalcular cronologicamente as avaliações após correções.
- [ ] Exibir a fórmula de rating vigente e o cálculo da força das equipes nas ações informativas da gestão, sinalizando a fase de calibração e mantendo o sorteio automático indisponível.
- [ ] Implementar consultas administrativas do histórico e dos dados lançados.

**Critério de conclusão** — o administrador consegue registrar uma partida completa em 5 × 5 ou 4 × 4, desde a lista dos participantes até a correção de um resultado finalizado, incluindo rodízio, gols sem assistência e recálculo do rating. Também consegue cancelar ou remarcar partidas, preservando as estatísticas. O motor inicial funciona na escalação manual e atualiza o rating desde a primeira partida.

## Etapa 3 — Primeira versão pública e implantação

- [ ] Implementar o site público sem login, com início, escalações confirmadas ou alterações divulgadas, histórico de partidas e perfis de jogadores.
- [ ] Exibir os rankings básicos de partidas, vitórias, empates, derrotas, gols, assistências e rating, com indicação provisória e da fase de calibração.
- [ ] Exibir as ações públicas de informação sobre a fórmula de rating e da força das equipes, usando os critérios e componentes efetivamente calculados.
- [ ] Aplicar os controles de acesso da API e testar a separação entre os dois domínios.
- [ ] Validar a usabilidade do registro pós-partida e das consultas em celulares.
- [ ] Configurar o build Linux x86-64, o serviço systemd e o Caddy, compatibilizando a operação com o sistema existente na VPS.
- [ ] Configurar os domínios, HTTPS, armazenamento persistente, backups e validar o procedimento de restauração em ambiente separado.
- [ ] Medir memória e espaço em disco durante os fluxos principais antes de liberar a aplicação.
- [ ] Publicar a primeira versão operacional.

**Marco de lançamento inicial** — o sistema deverá estar disponível, idealmente até a primeira rodada de 2027, com a gestão capaz de registrar os dados e atualizar o rating individual e as forças das equipes manuais. O sorteio automático será liberado posteriormente. Caso uma partida ocorra antes da publicação, seu lançamento retroativo permitirá incluí-la na temporada e na coleta.

## Etapa 4 — Estatísticas completas, troféus e retrospectiva

Estas funcionalidades utilizam os dados coletados desde o lançamento inicial e poderão ser entregues durante a coleta semanal. A classificação dos troféus Craque e Revelação depende do motor inicial de rating concluído na etapa 2.

- [ ] Completar indicadores individuais, aproveitamento, médias, saldos, sequências e evolução.
- [ ] Implementar classificação e estatísticas específicas de goleiros.
- [ ] Aplicar os critérios distintos para atuações completas e parciais no gol, partidas disputadas na linha, elegibilidade mínima e falta de amostra.
- [ ] Implementar estatísticas de duplas e confrontos diretos.
- [ ] Implementar os 18 troféus simbólicos, respectivos rankings, elegibilidade e primeiros lugares compartilhados.
- [ ] Implementar a configuração de divulgação na área de gestão, desabilitada por padrão, aplicando-a também na API pública.
- [ ] Exibir os critérios de cada troféu e dos indicadores relevantes por meio de ações de informação.
- [ ] Implementar a retrospectiva individual e o histórico por temporada, respeitando a visibilidade dos troféus.

**Critério de conclusão** — as classificações são recalculáveis a partir das partidas finalizadas e os troféus são consultáveis exclusivamente na gestão enquanto a divulgação pública estiver desabilitada.

## Etapa 5 — Coleta, calibração e escalação inteligente

A implementação da sugestão automática ocorrerá nesta etapa, com dados artificiais em ambiente de teste e testes automatizados enquanto a amostra real estiver sendo coletada. A liberação da sugestão automática em produção dependerá da coleta de dez partidas reais finalizadas. O rating inicial já deverá estar operacional para as escalações manuais desde a etapa 2.

- [ ] Implementar o algoritmo de sugestão, as posições preferenciais opcionais, a compensação para goleiros de aluguel, bloqueios e geração de novas combinações.
- [ ] Informar quando a quantidade de participantes ou os bloqueios inviabilizarem uma escalação, mantendo disponíveis a montagem manual e a alteração dos parâmetros da partida.
- [ ] Testar equipes equilibradas nos dois formatos com oito, nove, dez e onze participantes, rodízio, convidados, jogadores provisórios, goleiros diferentes e equipes editadas.
- [ ] Registrar pelo menos dez partidas efetivamente realizadas e finalizadas na coleta inicial, excluindo cancelamentos e semanas sem futebol.
- [ ] Validar e calibrar os parâmetros com as partidas reais, comparando as forças estimadas com os resultados observados.
- [ ] Reprocessar o histórico que for impactado pelos ajustes de calibração, registrar a versão do modelo e atualizar as explicações públicas de suas fórmulas.
- [ ] Validar o bloqueio de novas sugestões caso uma correção reduza o histórico para menos de dez partidas válidas.
- [ ] Liberar o sorteio inteligente para as rodadas seguintes.

**Marco de escalação inteligente** — após dez partidas válidas e verificação do modelo, o sistema passará a sugerir times e permitirá continuar editando e recalculando as equipes livremente.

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
