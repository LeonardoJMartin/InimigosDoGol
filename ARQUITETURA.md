# Inimigos do Gol — Arquitetura técnica

**Versão 1.1 — revisada para a temporada de 2027**

Este documento descreve a arquitetura aprovada para implementar as funcionalidades das [Regras de negócio](./REGRAS_DE_NEGOCIO.md), considerando a hospedagem em uma VPS Oracle compartilhada com outro sistema.

## 1. Ambiente de hospedagem

Configuração observada em consulta de infraestrutura realizada em 19 de dezembro de 2026 (UTC).

| Recurso | Configuração observada |
|---|---|
| Provedor | Oracle Cloud Infrastructure (OCI) |
| Sistema operacional | Ubuntu 24.04.3 LTS |
| Arquitetura de CPU | x86-64 (Linux amd64) |
| Processadores lógicos | 2 |
| Memória RAM total | 952 MiB |
| Memória disponível | 574 MiB no momento da consulta |
| Swap | Ausente no momento da consulta |
| Disco | Aproximadamente 37 GiB disponíveis de 45 GiB |
| Utilização compartilhada | Outro sistema em operação na mesma VPS |

As medições são referências para o dimensionamento. A memória e o espaço livre deverão ser conferidos novamente antes da implantação. A solução prioriza um frontend estático, um único processo de backend e um banco de dados embarcado.

## 2. Stack aprovada

| Camada | Tecnologia | Finalidade |
|---|---|---|
| Frontend | React + Vite | Interfaces públicas e administrativas responsivas, compiladas em arquivos estáticos. |
| Linguagem | TypeScript | Tipagem das aplicações e contratos de dados. |
| Estilização | Tailwind CSS | Layouts responsivos e identidade visual. |
| Componentes | shadcn/ui | Navegação, formulários, tabelas e informações contextuais. |
| Gráficos | Recharts | Estatísticas e evolução do rating. |
| Escalação interativa | dnd-kit | Movimentação visual de jogadores entre equipes. |
| Backend | Node.js LTS + Fastify | API HTTP e execução das regras de negócio. |
| Banco de dados | SQLite | Persistência local e transacional de baixo consumo de recursos. |
| ORM | Drizzle ORM | Esquema de dados, consultas tipadas e migrações. |
| Autenticação | Better Auth | Login administrativo e gerenciamento de sessões. |
| Servidor web e proxy reverso | Caddy | HTTPS, roteamento por domínio e arquivos estáticos. |
| Gerenciamento de processo | systemd | Inicialização, supervisão e registros do backend. |
| CI/CD | GitHub Actions | Verificações, testes, compilação e preparação da entrega. |
| Testes | Vitest + Playwright | Validação das regras de negócio, API e interfaces. |

As versões concretas serão selecionadas entre as versões estáveis e compatíveis durante a implementação. O arquivo de lock das dependências será versionado para permitir instalações reproduzíveis.

## 3. Arquitetura geral

A solução será organizada como um monólito modular. As duas interfaces compartilharão uma API, um banco de dados e a mesma implementação das regras de negócio.

```mermaid
flowchart TD
    P[Visitantes] --> D1[inimigosdogol.com.br]
    A[Administrador] --> D2[gestao.inimigosdogol.com.br]
    D1 --> C
    D2 --> C
    subgraph VPS["VPS Oracle / Ubuntu"]
        C[Caddy / HTTPS] --> W1[Frontend público estático]
        C --> W2[Frontend de gestão estático]
        C --> API[API Fastify / Node.js]
        API --> MOD[Módulos de negócio]
        MOD --> DB[(SQLite)]
    end
```

O Caddy servirá os arquivos estáticos de cada interface e encaminhará as requisições de API ao backend local. A aplicação utilizará a mesma origem de cada domínio para as chamadas de API.

## 4. Domínios e controle de acesso

| Endereço | Interface | Operações permitidas |
|---|---|---|
| `inimigosdogol.com.br` | Consulta pública sem login | Leitura dos dados públicos e das informações cuja divulgação foi habilitada. |
| `gestao.inimigosdogol.com.br` | Gestão autenticada | Login, consultas de gestão e operações administrativas. |

- O backend escutará uma porta local da VPS, definida na implantação. O acesso web externo será encaminhado pelo Caddy.
- A exposição das rotas será controlada conforme o domínio. O backend verificará a autorização de todas as operações administrativas.
- A configuração de visibilidade dos troféus será aplicada às consultas públicas pela API e às interfaces.
- As alterações administrativas deverão atualizar os dados consultados no site público.
- Após a configuração dos domínios e da conectividade necessária, o Caddy gerenciará o HTTPS dos dois endereços.
- A configuração de rede e do servidor web deverá ser compatibilizada com os serviços existentes antes da implantação.

## 5. Organização do repositório

Estrutura de referência para o desenvolvimento em um único repositório.

```text
InimigosDoGol/
├── apps/
│   ├── web/                 # React/Vite, interfaces pública e administrativa
│   └── api/                 # Fastify, regras de negócio e persistência
├── packages/
│   └── shared/              # Tipos e contratos compartilhados necessários
├── .github/
│   └── workflows/           # Testes, verificações e build de entrega
├── REGRAS_DE_NEGOCIO.md
├── ARQUITETURA.md
└── ROADMAP.md
```

O projeto web gerará artefatos estáticos para cada interface. Os componentes visuais poderão ser compartilhados pelo frontend. Os contratos compartilhados conterão apenas estruturas de dados apropriadas para uso pelo navegador.

## 6. Backend e módulos de negócio

| Módulo | Responsabilidade |
|---|---|
| Jogadores | Cadastros, preferências e identificação dos goleiros. |
| Temporadas | Períodos anuais e preservação do histórico. |
| Partidas | Formato 5 × 5 ou 4 × 4, ciclo de situação, cancelamentos, remarcações, participantes, equipes, rodízio, placares e eventos. |
| Escalação | Montagem manual, sugestão automática e recálculo de força conforme o formato. |
| Rating | Avaliação individual, força coletiva, histórico e calibração. |
| Estatísticas | Contagens, médias, aproveitamento, duplas e confrontos. |
| Troféus | Classificações simbólicas, elegibilidade e divulgação. |
| Administração | Sessões autenticadas, permissões e configurações. |

As rotas HTTP deverão validar os dados recebidos. Os serviços de negócio executarão as regras e a camada de persistência aplicará as alterações no banco. Operações interdependentes, como finalização e correção de partidas, deverão ser transacionais. Repetições de uma mesma finalização deverão preservar uma única partida e um único conjunto de resultados. Consultas públicas deverão refletir o último estado finalizado e válido, inclusive durante uma correção.

## 7. Banco de dados e persistência

O SQLite utilizará um arquivo persistente em disco local, separado dos artefatos do frontend e do backend. O cenário de um administrador, consultas de um pequeno grupo e registros semanais é compatível com o armazenamento embarcado.

- Utilizar o modo WAL para favorecer consultas durante operações de escrita. [Documentação do SQLite](https://sqlite.org/wal.html).
- Ativar a integridade referencial, configurar a espera em caso de contenção de escrita e utilizar transações para alterações relacionadas.
- Versionar o esquema e as migrações gerenciadas pelo Drizzle ORM.
- Armazenar as fotografias enviadas pela gestão no SQLite e incluí-las no backup. A temporada pública usa `GET /api/public/players/:id/photo` e a lista da gestão usa `GET /api/admin/players/:id/photo` com a revisão do cadastro na URL. No PUT do jogador, omitir `photo` mantém o arquivo, enviar uma string vazia remove a foto e enviar uma imagem substitui o conteúdo.

### 7.1. Entidades principais

`POST /api/admin/players` exige um UUID em `requestKey`. A tabela `player_creations` registra a chave, o ID e o hash dos campos validados na mesma transação da criação. Uma repetição idêntica devolve o jogador com a revisão atual. Conteúdo diferente com a mesma chave retorna HTTP 409. O PUT continua usando a revisão do jogador.

| Entidade | Conteúdo |
|---|---|
| Jogador | Identificação única, situação ativo/inativo, foto, posições preferenciais e características esportivas. |
| Temporada | Ano e vigência. |
| Partida | Data local, situação, motivo opcional de cancelamento, formato de jogo planejado e efetivo (5 × 5 ou 4 × 4), temporada e placar. |
| Equipe da partida | Composição planejada e efetiva, configuração do gol correspondente e registro histórico das forças calculadas. |
| Participação | Jogador, seleção e participação efetiva, vínculos com equipes, função exercida e equipe de referência para atribuição única do resultado. |
| Evento de gol | Equipe beneficiada, autor, assistência opcional, gol contra e, quando disponível, goleiro que sofreu o gol. |
| Atuação no gol | O goleiro fixo da equipe atua integralmente. O revezamento não cria atuações individuais. Dados parciais antigos são preservados. |
| Histórico de rating | Rating geral pré e pós-partida, força específica do goleiro quando aplicável, versão e parâmetros do modelo, com referência dos ratings usados em escalações publicadas. |
| Configurações | Visibilidade dos troféus e parâmetros operacionais. |
| Autenticação | Conta administrativa e sessões gerenciadas pelo Better Auth. |

O histórico das partidas, seus contadores individuais finalizados e os eventos detalhados legados será a fonte das estatísticas e classificações. Resultados derivados eventualmente armazenados deverão poder ser recalculados de forma consistente.

A partida possui um contador provisório persistido em SQLite, separado do resultado final. A API pública `GET /api/public/live` fornece apenas partidas confirmadas e seus jogadores e totais. As rotas administrativas `GET /api/admin/live` e `POST /api/admin/live/:id` exigem autorização de gestão. As alterações incrementais são transacionais, limitadas aos jogadores da escalação e validadas no servidor. O frontend espera três segundos após concluir cada leitura antes de iniciar a próxima. O cancelamento compara os contadores confirmados pelo administrador com o estado atual.

Ao abrir o resultado, a gestão guarda a data, os totais provisórios e a revisão do placar em `liveSource`. Cancelamentos e remarcações enviam `expectedLiveRevision`. A API compara a revisão e os totais na transação de gravação. Uma divergência retorna HTTP 409. A revisão do placar volta a zero ao encerrar a contagem ou remarcar, quando também muda a revisão da partida. Resultados legados continuam no formato detalhado durante a correção, com autoria, assistência e atribuição ao goleiro por evento.

Em preparação, `POST /api/admin/matches/:id/reduce-count` permite apenas diminuir contadores existentes. Usa as duas revisões e a mesma deduplicação de ações do placar confirmado. A partida permanece fora da lista pública de placares.

Nos resultados antigos com períodos parciais no gol, a presença ou ausência de `counts` determina se a atribuição de gols pode ser avaliada até em um 0 × 0. As correções preservam o formato original.

A migração 0011 sinaliza em `opening_review` partidas já finalizadas cuja revisão permite uma remarcação antiga com nova finalização. As amostras são mantidas até conferência. A gestão chama `POST /api/admin/matches/:id/review-openings` com `revision` e `activeIds`. O valor nulo confirma as referências salvas. Uma lista substitui as referências de estreia da partida e dispara o recálculo na mesma transação. Uma remarcação com limpeza também encerra o aviso.

Ao cancelar uma partida finalizada ou devolvê-la automaticamente à preparação, `historical_lineups` conserva as composições planejada e efetiva usadas na validação da função de cada jogador. A prévia efetiva e o recálculo consultam a mesma amostra em `opening_cohorts`, vinculada à partida, ao jogador e à data salva em `source_date`. A remarcação com limpeza descarta a escalação histórica e as amostras da partida na mesma transação. Uma correção de data de um resultado finalizado atualiza o vínculo e mantém a referência. A migração sinaliza com `history_review` os casos de origem incerta para [conferência em cópia anterior](./deploy/README.md).

A criação registra uma assinatura do pedido validado em `creation_hash`. Uma repetição idêntica da chave e do conteúdo retorna a partida existente. Dados diferentes ou uma chave antiga sem assinatura geram HTTP 409 com o identificador da partida, para permitir a revisão sem duplicação. Se outra gravação já alterou a partida, a gestão bloqueia o envio do formulário local até que o usuário reabra a versão salva. A revisão usada na próxima gravação acompanha os dados carregados.

A revisão da partida é incrementada a cada gravação de estado. A gestão envia a revisão exibida ao salvar a partida ou lançar um evento ao vivo. A API rejeita uma revisão desatualizada com HTTP 409. Os lançamentos incrementais mantêm a revisão da partida para permitir operações simultâneas sobre a mesma escalação. A API compara os totais provisórios por jogador e equipe na finalização, no cancelamento e na remarcação. Mesmo em preparação, todos os lançamentos mantidos precisam corresponder à escalação planejada.

O cadastro de cada jogador possui revisão própria. O `PUT /api/admin/players/:id` exige a revisão lida pelo formulário. A atualização confere essa revisão e a incrementa na mesma instrução SQL. Em caso de conflito, a API retorna HTTP 409 e a gestão preserva o formulário até o administrador reabrir o cadastro salvo. O recálculo do rating mantém a revisão cadastral.

Os cálculos de desempenho utilizam partidas realizadas e finalizadas. O servidor impede a finalização antes da data no fuso `America/Sao_Paulo`. Na atualização, resultados com data futura que já estejam finalizados voltam à preparação com os dados preservados e o rating é recalculado. Remarcações preservam a identidade e a escalação divulgada. Quando há placar ou resultado provisório, a limpeza dos dados da data anterior exige confirmação. O formato escolhido define a quantidade de vagas simultâneas de cada equipe, incluindo o goleiro.

Os registros de jogadores vinculados ao histórico deverão ser preservados quando forem inativados. A modelagem deverá permitir vincular cada gol e assistência à equipe do evento, mesmo quando um atleta jogar por ambos os lados, e utilizar a equipe de referência para estatísticas de resultado, dupla e confronto direto.

## 8. Rating e escalação

Os módulos de cálculo deverão funcionar independentemente da interface e da persistência, permitindo testes diretos das regras.

- Rating individual de 0 a 100, contínuo entre temporadas, com indicação provisória nas primeiras cinco participações.
- Um único rating geral por atleta, com estimativa específica da força no gol para o balanceamento. Participantes do revezamento serão tratados como jogadores de linha para a avaliação individual. A escalação efetiva determina automaticamente a função de cada atleta.
- Pesos iniciais de 60% para resultado, 20% para saldo de gols e 20% para desempenho individual. Para jogadores de linha, o último componente será dividido igualmente entre gols e assistências.
- Rating da equipe composto por 75% da média dos ratings dos jogadores de linha em rodízio e 25% da força do goleiro.
- Ativação inicial do sorteio após dez partidas efetivamente realizadas e finalizadas, considerando os formatos 5 × 5 e 4 × 4. Semanas sem futebol e cancelamentos ficam fora da amostra.
- A fórmula de força das equipes será aplicada nos dois formatos, respeitando a quantidade de vagas simultâneas e a distribuição do rodízio.
- O sorteio inteligente deverá contemplar de oito a quatorze participantes, incluindo goleiros e até dois jogadores em rodízio por equipe, conforme o formato selecionado.
- As sugestões automáticas e as edições manuais utilizarão o mesmo cálculo de força.

A fórmula inicial de atualização individual e a normalização dos componentes deverão estar disponíveis para a escalação manual e finalização de resultados antes do lançamento. A calibração com dados reais ocorrerá posteriormente, nos termos das [regras de negócio](./REGRAS_DE_NEGOCIO.md). O modelo deverá possuir versão e parâmetros registrados, permitindo reproduzir e recalcular os resultados por data da partida e identificador estável em caso de empate de datas. O recálculo utilizará as avaliações anteriores a cada partida e preservará a referência da composição publicada à época. O conjunto de classificações deverá ser atualizado de forma consistente, incluindo temporadas posteriores afetadas por correções. A API fornecerá os critérios e componentes efetivamente utilizados para exibição nas ações de informação do frontend.

## 9. Autenticação e proteção dos dados

O Better Auth gerenciará o login e as sessões. Inicialmente haverá uma conta administrativa criada por um procedimento de configuração controlado, com cadastro público desabilitado.

- O cadastro esportivo dos jogadores será independente da conta de gestão.
- A sessão administrativa utilizará cookies seguros e restritos ao domínio de gestão.
- As operações administrativas deverão exigir sessão válida e autorização no servidor.
- A configuração de domínio e origem deverá ser validada pelo backend a partir de dados confiáveis do proxy. Os endpoints públicos retornarão somente campos apropriados à consulta pública.
- A visibilidade dos troféus será aplicada no backend e em todas as páginas públicas que os exibem, incluindo as conquistas no perfil do jogador. Em caso de uso de cache, a alteração da visibilidade deverá invalidar imediatamente o conteúdo de troféus antes da próxima consulta pública.
- Segredos, credenciais, chaves de sessão e dados reais de produção ficarão fora do repositório Git e dos diretórios públicos.
- A configuração do proxy, os limites para tentativas de login e as origens aceitas serão definidos para o ambiente de produção.

## 10. Operação e implantação

A API será executada como um único serviço Node.js gerenciado pelo systemd, sob um usuário dedicado, com supervisão e logs no journal. O Caddy servirá os arquivos estáticos diretamente do disco.

```mermaid
flowchart LR
    G[GitHub / código] --> T[Validações e testes]
    T --> B[Build web e API]
    B --> A[Artefatos Linux x86-64]
    A --> D[Implantação na VPS]
    D --> M[Migrações e verificação de saúde]
```

- O GitHub Actions executará os testes e a compilação fora da VPS, gerando artefatos compatíveis com Linux x86-64, incluindo dependências nativas eventualmente utilizadas pelo SQLite.
- A implantação deverá preservar o diretório de dados, aplicar as migrações pertinentes, atualizar os artefatos e verificar o funcionamento do serviço.
- A implantação deverá ter um procedimento de recuperação em caso de falha, com artefatos anteriores disponíveis e backup consistente para as migrações que impactarem o esquema de dados.
- A entrega poderá ser automatizada após a configuração da infraestrutura e das credenciais necessárias.
- O consumo incremental de memória será medido em repouso e durante consultas, gravações de partidas e cálculos de escalação.
- Será avaliada a configuração de swap para proteção adicional, considerando o servidor compartilhado e os recursos disponíveis.

### 10.1. Testes prioritários

- Unitários com Vitest para rating, equilíbrio nos formatos 5 × 5 e 4 × 4, goleiros, troféus, elegibilidade e desempates.
- Integração de escalações com todos os totais de oito a quatorze jogadores, nos formatos compatíveis com até dois reservas por equipe; lista incompleta e bloqueios inviáveis; modos de goleiro; partida 0 × 0, gols sem assistência e gols contra; validação do placar e da participação efetiva.
- Integração das rotas, cancelamento e remarcação de partidas, correções inclusive de temporada anterior, reprocessamento cronológico do rating, finalização repetida, preservação de dados e critérios para liberação do sorteio após dez partidas.
- Testes de autorização para acessos anônimos, sessões inválidas, domínios e origens indevidos, cadastro de gestão desabilitado para o público e visibilidade dos troféus nas consultas diretas e após alteração da configuração.
- Fluxos de navegador com Playwright para consulta, edição de escalação, registro de resultados e transparência dos cálculos em celular e desktop.

Antes da publicação, validar a restauração de backup em ambiente separado e medir a memória durante os fluxos principais para confirmar a compatibilidade com a VPS compartilhada.

## 11. Backups e monitoramento

- Realizar backup diário consistente do SQLite utilizando sua API de backup ou comando apropriado de cópia do banco em uso. [Documentação oficial](https://sqlite.org/backup.html).
- Incluir as fotografias armazenadas no próprio SQLite.
- Manter cópias protegidas em local independente da VPS e verificar periodicamente o procedimento de restauração.
- Realizar backup adicional antes de migrações relevantes.
- Acompanhar a disponibilidade da aplicação, a memória, o espaço em disco e os registros de erro do serviço.

## 12. Escopo da implantação

A arquitetura está definida para orientar o desenvolvimento. A configuração concreta do DNS, HTTPS, systemd, backups, eventual swap e automação de entrega será realizada na etapa de publicação. Esta etapa de documentação não altera o ambiente de produção.
