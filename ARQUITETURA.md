# Inimigos do Gol — Arquitetura técnica

**Versão 1.0 — aprovada para a temporada de 2027**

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
└── ARQUITETURA.md
```

O projeto web gerará artefatos estáticos para cada interface. Os componentes visuais poderão ser compartilhados pelo frontend. Os contratos compartilhados conterão apenas estruturas de dados apropriadas para uso pelo navegador.

## 6. Backend e módulos de negócio

| Módulo | Responsabilidade |
|---|---|
| Jogadores | Cadastros, preferências e identificação dos goleiros. |
| Temporadas | Períodos anuais e preservação do histórico. |
| Partidas | Participantes, equipes, rodízio, placares e eventos. |
| Escalação | Montagem manual, sugestão automática e recálculo de força. |
| Rating | Avaliação individual, força coletiva, histórico e calibração. |
| Estatísticas | Contagens, médias, aproveitamento, duplas e confrontos. |
| Troféus | Classificações simbólicas, elegibilidade e divulgação. |
| Administração | Sessões autenticadas, permissões e configurações. |

As rotas HTTP deverão validar os dados recebidos. Os serviços de negócio executarão as regras e a camada de persistência aplicará as alterações no banco. Operações interdependentes, como finalização e correção de partidas, deverão ser transacionais.

## 7. Banco de dados e persistência

O SQLite utilizará um arquivo persistente em disco local, separado dos artefatos do frontend e do backend. O cenário de um administrador, consultas de um pequeno grupo e registros semanais é compatível com o armazenamento embarcado.

- Utilizar o modo WAL para favorecer consultas durante operações de escrita. [Documentação do SQLite](https://sqlite.org/wal.html).
- Ativar a integridade referencial, configurar a espera em caso de contenção de escrita e utilizar transações para alterações relacionadas.
- Versionar o esquema e as migrações gerenciadas pelo Drizzle ORM.
- Manter fotografias de jogadores, quando utilizadas, em diretório persistente contemplado pela rotina de backup.

### 7.1. Entidades principais

| Entidade | Conteúdo |
|---|---|
| Jogador | Identificação, foto, posições preferenciais e características esportivas. |
| Temporada | Ano e vigência. |
| Partida | Data, situação, temporada e placar. |
| Equipe da partida | Composição, configuração do gol e dados de equilíbrio. |
| Participação | Jogador, equipe, função e atribuição de resultado. |
| Evento de gol | Equipe beneficiada, autor, assistência opcional e gol contra. |
| Atuação no gol | Informações disponíveis sobre goleiros e revezamento. |
| Histórico de rating | Avaliações por partida e parâmetros do modelo aplicado. |
| Configurações | Visibilidade dos troféus e parâmetros operacionais. |
| Autenticação | Conta administrativa e sessões gerenciadas pelo Better Auth. |

O histórico das partidas e seus eventos será a fonte das estatísticas e classificações. Resultados derivados eventualmente armazenados deverão poder ser recalculados de forma consistente.

## 8. Rating e escalação

Os módulos de cálculo deverão funcionar independentemente da interface e da persistência, permitindo testes diretos das regras.

- Rating individual de 0 a 100, contínuo entre temporadas, com indicação provisória nas primeiras cinco participações.
- Pesos iniciais de 60% para resultado, 20% para saldo de gols e 20% para desempenho individual. Para jogadores de linha, o último componente será dividido igualmente entre gols e assistências.
- Rating da equipe composto por 75% da média dos ratings dos jogadores de linha em rodízio e 25% da força do goleiro.
- Ativação inicial do sorteio após dez partidas finalizadas.
- As sugestões automáticas e as edições manuais utilizarão o mesmo cálculo de força.

A fórmula efetiva de atualização individual e a normalização dos componentes serão implementadas e calibradas conforme as [regras de negócio](./REGRAS_DE_NEGOCIO.md). O modelo deverá possuir versão e parâmetros registrados, permitindo reproduzir e recalcular os resultados em ordem cronológica quando houver correções. A API fornecerá os critérios e componentes efetivamente utilizados para exibição nas ações de informação do frontend.

## 9. Autenticação e proteção dos dados

O Better Auth gerenciará o login e as sessões. Inicialmente haverá uma conta administrativa criada por um procedimento de configuração controlado, com cadastro público desabilitado.

- O cadastro esportivo dos jogadores será independente da conta de gestão.
- A sessão administrativa utilizará cookies seguros e restritos ao domínio de gestão.
- As operações administrativas deverão exigir sessão válida e autorização no servidor.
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
- A entrega poderá ser automatizada após a configuração da infraestrutura e das credenciais necessárias.
- O consumo incremental de memória será medido em repouso e durante consultas, gravações de partidas e cálculos de escalação.
- Será avaliada a configuração de swap para proteção adicional, considerando o servidor compartilhado e os recursos disponíveis.

### 10.1. Testes prioritários

- Unitários com Vitest para rating, equilíbrio, goleiros, troféus, elegibilidade e desempates.
- Integração das rotas, autorização, correção de partidas, consistência dos dados e visibilidade dos troféus.
- Fluxos de navegador com Playwright para consulta, edição de escalação, registro de resultados e transparência dos cálculos em celular e desktop.

## 11. Backups e monitoramento

- Realizar backup diário consistente do SQLite utilizando sua API de backup ou comando apropriado de cópia do banco em uso. [Documentação oficial](https://sqlite.org/backup.html).
- Incluir fotografias e demais arquivos persistentes, caso existam.
- Manter cópias protegidas em local independente da VPS e verificar periodicamente o procedimento de restauração.
- Realizar backup adicional antes de migrações relevantes.
- Acompanhar a disponibilidade da aplicação, a memória, o espaço em disco e os registros de erro do serviço.

## 12. Escopo da implantação

A arquitetura está definida para orientar o desenvolvimento. A configuração concreta do DNS, HTTPS, systemd, backups, eventual swap e automação de entrega será realizada na etapa de publicação. Esta etapa de documentação não altera o ambiente de produção.
