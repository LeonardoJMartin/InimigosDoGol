# Inimigos do Gol

Sistema de gestão e consulta do futebol society do grupo, organizado conforme a [arquitetura](ARQUITETURA.md), as [regras de negócio](REGRAS_DE_NEGOCIO.md) e o [roadmap](ROADMAP.md).

## Desenvolvimento local

Requisitos: Node.js 24 LTS e pnpm 11.25.0.

```sh
pnpm install --frozen-lockfile
pnpm db:migrate
pnpm dev
```

| Serviço | Endereço local |
|---|---|
| Site público | http://127.0.0.1:5173 |
| Gestão | http://127.0.0.1:5174 |
| API (health check) | http://127.0.0.1:3000/api/health |

Os dois frontends encaminham `/api` à mesma API durante o desenvolvimento. O banco é criado em `data/inimigos-do-gol.sqlite`, com migrações automáticas na inicialização da API. Para alterar as configurações, copie `apps/api/.env.example` para `apps/api/.env`. Caso altere a porta da API, ajuste também a variável de ambiente `API_PROXY_TARGET` ao iniciar o frontend.

## Conta administrativa

A gestão utiliza Better Auth com cadastro público desabilitado. Configure no ambiente da API um segredo aleatório estável com pelo menos 32 caracteres (`BETTER_AUTH_SECRET`) e informe o e-mail e a senha inicial da pessoa (`ADMIN_EMAIL`, `ADMIN_PASSWORD`, no mínimo 8 caracteres). Execute o comando uma vez por conta, usando um e-mail distinto para cada pessoa.

```sh
pnpm --filter @idg/api admin:provision
```

O comando pede o nome da pessoa administradora e usa esse nome na saudação da gestão. Em execução sem terminal interativo, forneça o nome via `ADMIN_NAME`. Após criar a conta, retire as credenciais iniciais do ambiente e preserve o segredo da sessão. Entre pela área de gestão. Em produção, configure `ADMIN_ORIGIN` com a origem HTTPS da gestão. O proxy deverá preservar o cabeçalho Host. O domínio público não tem acesso às rotas administrativas.

O cadastro esportivo é independente da conta de acesso. Fotografias enviadas pela gestão são opcionais e persistidas no banco SQLite (até 350 KB por foto no formulário), incluindo-as no backup consistente do banco. Identificadores de jogadores e partidas são permanentes.

Na gestão, selecione os nomes da lista do WhatsApp e atribua equipes e modalidade do gol para aquela partida. Salve em preparação ou confirme a escalação. Na partida confirmada, use **Placar ao vivo** para registrar gols, assistências e gols contra. Em **Partidas → Registrar resultado**, o formulário importa o placar provisório. Revise a composição efetiva, o placar e as atuações no gol antes de finalizar. Se houver lançamentos ao vivo após a abertura do formulário, use **Recarregar placar ao vivo** e reaplique os ajustes necessários.

Quando outra aba salvar ou finalizar a partida, use **Reabrir partida salva** para carregar a versão que está no servidor. Para remarcar, salve a nova data antes de finalizar.

Resultados antigos registrados gol a gol têm um editor de eventos que preserva a assistência e o goleiro associado a cada gol. Nos resultados em preparação desse formato, **Conferir placar ao vivo** exibe os lançamentos recentes para comparação com os eventos. A finalização é permitida a partir da data da partida no horário de Brasília. Para remarcar um jogo com placar ou resultado em preparação, confirme a limpeza dos dados provisórios. Uma correção válida atualiza a evolução cronológica.

O motor vigente é o **1.1.0**. O sorteio inteligente depende de pelo menos dez partidas válidas anteriores à rodada e da aprovação da calibração da versão em uso. Na gestão, consulte o andamento em **Configurações**.

## Verificação

```sh
pnpm exec playwright install chromium
pnpm check
```

`check` executa lint, verificação TypeScript, Vitest, build e Playwright. Os testes de navegador usam os builds locais e os servidores Vite de desenvolvimento nas portas 3100, 4173, 4174, 4183 e 4184. Cada execução usa um banco separado em `data/e2e-<pid>.sqlite` e provisiona uma conta temporária. Se alguma porta estiver ocupada, defina `IDG_E2E_PORT_OFFSET` para somar um deslocamento a todas elas. No PowerShell, por exemplo, use `$env:IDG_E2E_PORT_OFFSET = '12000'` antes de executar `pnpm check`. Os testes de backup precisam de permissão para criar hard links no diretório temporário.

Os builds são gerados em `apps/web/dist/public`, `apps/web/dist/admin` e `apps/api/dist`. A API compilada pode ser executada com `pnpm --filter @idg/api start`. O GitHub Actions gera um pacote Linux x86-64 da API com o código compilado, as migrações e as dependências de produção. Antes de compactá-lo, verifica se os links das dependências permanecem dentro do pacote e testa a migração diretamente nele. A configuração de implantação segue as etapas previstas no roadmap.

Para gerar uma migração após modificar o esquema Drizzle, execute `pnpm db:generate`, revise e versione os arquivos em `apps/api/drizzle`, então execute `pnpm db:migrate`.

## Identidade visual

O escudo IDG combina a sigla do grupo, listras esportivas e contorno em lima. A paleta parte de verde-floresta (`#132C25`), verde-quadra (`#24503D`), lima (`#CBE564`) e branco quente (`#F4F5EF`). Barlow Condensed é usada nos títulos e Inter no conteúdo. As fontes são servidas localmente pelo build. Ambas as interfaces compartilham escudo, navegação, botões, cartões e estilos responsivos.

A gestão disponibiliza login, jogadores, temporadas, escalação manual, registro e correção de partidas e histórico de avaliações. O site público permite consultar escalações divulgadas, resultados, rankings básicos e perfis sem login. As páginas de ranking, jogadores, partidas e escalação permitem selecionar uma temporada ou todo o histórico. A divulgação de troféus segue desabilitada.

## Implantação

O [procedimento de publicação](deploy/README.md) descreve a preparação da VPS compartilhada, configuração dos domínios, HTTPS, ativação e recuperação de versões, backup consistente, restauração em ambiente isolado e medições de recursos. Os arquivos do Caddy e systemd estão no diretório `deploy/`.

No Windows, os atalhos de publicação executam `deploy/publicar.ps1`. O atalho local do placar também funciona sem a demonstração opcional em `.artifacts/`, usando os servidores de desenvolvimento e a conta local configurada acima.

O administrador pode baixar uma cópia SQLite em **Configurações → Backup manual** e confirmar o armazenamento externo. A gestão alerta quando não há confirmação de uma cópia há mais de 30 dias. O procedimento de recuperação permite restaurar essa cópia em uma VPS nova.
