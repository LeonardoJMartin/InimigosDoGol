# Implantação na VPS Oracle

Antes de publicar correções, confira no PR ou no registro versionado a [evidência de regressão de cada falha](../AGENTS.md) e a aprovação da suíte completa no CI do commit escolhido. Interrompa a publicação se alguma dessas verificações estiver pendente.

Baixe os quatro arquivos originais da mesma execução aprovada do GitHub Actions — `web-public.zip`, `web-admin.zip`, `api-linux-x64.zip` e `release-manifest.zip`. O manifesto identifica o commit, a execução e a tentativa, além dos hashes SHA-256 dos outros três ZIPs. Confira a execução indicada com a aprovada. A verificação pressupõe que o manifesto veio do CI confiável. Recompactar os pacotes altera os hashes.

## 1. Levantamento prévio

Registre os resultados e repita as medições após a publicação. Identifique o serviço web e os serviços do outro sistema. Verifique se há porta livre, memória disponível e espaço em disco.

```sh
uname -m
free -m
swapon --show
df -h /
sudo ss -ltnp
systemctl list-units --type=service --state=running
sudo systemctl status caddy --no-pager
```

Confirme a disponibilidade da porta local 3137 e dos domínios. Se o outro sistema usar Caddy, mantenha os blocos existentes e use um arquivo adicional importado pela configuração atual. Se outro proxy ocupar 80/443, planeje a integração com ele antes de alterar a rede. Confira a resolução DNS, inclusive registros AAAA, e as regras de entrada 80/443 existentes na Oracle. Avalie a necessidade de swap com base na memória disponível e no consumo observado.

## 2. Preparação inicial

Instale uma distribuição oficial do Node.js 24 x86-64 com checksum verificado em `/opt/inimigos-do-gol/node`. O runtime dedicado conserva a configuração Node.js dos demais serviços da VPS. Crie um usuário sem login e os diretórios exclusivos do projeto.

```sh
sudo useradd --system --no-create-home --shell /usr/sbin/nologin inimigos-do-gol
sudo install -d -m 0755 /srv/inimigos-do-gol/releases
sudo install -d -o inimigos-do-gol -g inimigos-do-gol -m 0700 /var/lib/inimigos-do-gol /var/backups/inimigos-do-gol
sudo install -d -m 0700 /etc/inimigos-do-gol
sudo install -m 0600 deploy/api.env.example /etc/inimigos-do-gol/api.env
sudoedit /etc/inimigos-do-gol/api.env
```

Na configuração do ambiente, defina `BETTER_AUTH_SECRET` com valor aleatório estável (por exemplo, gerado por `openssl rand -hex 32`). Preserve esse segredo de sessão em armazenamento privado independente. Instale as unidades do projeto e atualize a leitura do systemd.

```sh
sudo install -m 0644 deploy/inimigos-do-gol.service deploy/inimigos-do-gol-backup.service deploy/inimigos-do-gol-backup.timer /etc/systemd/system/
sudo systemctl daemon-reload
sudo systemd-analyze verify /etc/systemd/system/inimigos-do-gol*.service /etc/systemd/system/inimigos-do-gol-backup.timer
```

## 3. Preparação e ativação da versão

Para a primeira instalação ou a recuperação em uma VPS nova, transfira os quatro ZIPs e os scripts `deploy-publication-release.sh` e `activate-release.sh` para uma pasta temporária. Nessa pasta, extraia apenas o manifesto. Em uma sessão root, informe o SHA completo e crie o diretório da versão. O terceiro argumento de `verify_manifest` registra o manifesto validado em `.publication-checksums` e recusa substituir uma execução diferente.

```sh
sha='<SHA>'
release="/srv/inimigos-do-gol/releases/$sha"
python3 -m zipfile -e release-manifest.zip . &&
  install -d -m 0755 "$release" &&
  bash -c 'source ./deploy-publication-release.sh && verify_manifest . "$1" "$2"' _ "$sha" "$release"
```

Prossiga somente com a verificação aprovada. Extraia os ZIPs dos frontends em `web-public/` e `web-admin/` e o TAR da API em `api/`, no diretório `/srv/inimigos-do-gol/releases/<SHA>`. Preserve os links internos do TAR. Os arquivos estáticos e a API devem ser legíveis pelos respectivos processos, com o código protegido contra escrita pelo usuário de serviço.

Em uma primeira implantação, provisione a primeira conta administrativa antes de publicar o Caddy. Na recuperação de um backup operacional, preserve as contas existentes e siga a seção 5. Para adicionar contas em uma instalação ativa, defina `release=/srv/inimigos-do-gol/current` e repita o bloco uma vez por pessoa. Cada conta exige um e-mail distinto. Em uma sessão root, carregue a configuração protegida e forneça as credenciais iniciais pelo terminal sem gravá-las no histórico do shell.

```sh
set -a
source /etc/inimigos-do-gol/api.env
set +a
read -r -p 'Nome da pessoa administradora: ' ADMIN_NAME
read -r -p 'E-mail: ' ADMIN_EMAIL
read -r -s -p 'Senha de gestão: ' ADMIN_PASSWORD
echo
export ADMIN_NAME ADMIN_EMAIL ADMIN_PASSWORD
runuser -u inimigos-do-gol --preserve-environment -- /opt/inimigos-do-gol/node/bin/node "$release/api/dist/provision-admin.js"
unset ADMIN_NAME ADMIN_EMAIL ADMIN_PASSWORD BETTER_AUTH_SECRET
```

Execute a ativação pelo script com o SHA da entrega. Ele usa lock exclusivo e executa `verify-restore` antes de parar a API IDG. Depois cria o backup consistente prévio, aplica as migrações, alterna o link da versão e verifica a saúde local. Em caso de falha, preserva os arquivos do estado malsucedido e restaura o banco e a versão anteriores quando existentes.

Em produção (`NODE_ENV=production` ou origem de gestão fora do desenvolvimento local), a API e o comando de migração exigem um arquivo existente, íntegro e com administrador provisionado. Se o arquivo faltar numa instalação existente, confira o volume e `DATABASE_PATH` antes de restaurar a cópia verificada. Reserve a criação pelo provisionamento para a primeira instalação.

```sh
sudo bash ./activate-release.sh "$sha"
sudo systemctl status inimigos-do-gol.service inimigos-do-gol-backup.timer --no-pager
sudo journalctl -u inimigos-do-gol.service -n 50 --no-pager
```

Para atualizar a VPS já ativa, o auxiliar `deploy/deploy-publication-release.sh` recebe um diretório de preparação `/tmp/idg-publicacao.XXXXXXXX` e o SHA completo da entrega. Nesse diretório, coloque os três ZIPs da aplicação, `activate-release.sh` e `release-manifest.txt` extraído do quarto ZIP. O auxiliar valida o SHA e os três hashes antes da extração, testa a migração em uma cópia do banco e só então disponibiliza o diretório definitivo da versão. Uma nova tentativa pode reutilizar a versão preparada com o mesmo manifesto.

A migração `0009_live_actions_and_openings` guarda as ações do placar e as amostras de estreia. Ela importa as referências existentes em `rating_history` e remove o vínculo com o placar encerrado nos resultados cancelados. Referências que já tinham sido apagadas em versões antigas só podem ser recuperadas se uma cópia anterior ainda as contiver.

A migração `0010_historical_lineups` zera a revisão dos placares encerrados e remove amostras de partidas sem resultado. Na versão 0009, a amostra podia sobreviver à remarcação. Para recuperar automaticamente as funções de um jogo que saiu da finalização, a migração exige composição, amostra e uma sequência de revisões que exclua a substituição do resultado. Isso abrange cancelamentos nas revisões 1 e 2 e retornos à preparação na revisão 1.

Na cópia migrada, liste as partidas que exigem conferência com `SELECT id, date, status FROM matches WHERE history_review = 1 ORDER BY date, id;`. Compare a data, o resultado e as escalações com uma cópia anterior à alteração antes de recuperar esses registros. A gestão sinaliza **Conferir histórico** e aplica o cadastro atual. Amostras sem origem comprovada ficam com `opening_cohorts.source_date` nula e não entram no cálculo. Uma nova finalização registra a referência válida e encerra o aviso, assim como a remarcação com limpeza. Após atualizar a API e a gestão, recarregue as abas abertas para enviar a revisão do placar.

A migração `0011_player_creations_and_opening_review` exige que a gestão envie a chave do cadastro ao criar um jogador. Recarregue as abas após a atualização. Na cópia migrada, consulte `SELECT id, date FROM matches WHERE opening_review = 1 ORDER BY date, id;`. O aviso abrange partidas finalizadas com amostras e três ou mais revisões, inclusive correções legítimas. Confira os registros com um backup da data do jogo em **Partidas → Conferir amostras de estreia**. Sem evidência suficiente, mantenha o aviso e os dados originais.

A migração `0012_match_roster_and_estimates` acrescenta a lista de ativos da partida e o histórico anual de estimativas anteriores à estreia. Para partidas antigas, aproveita a lista quando as amostras da data coincidem e conserva as referências individuais. Se uma correção exigir uma média de estreia sem referência histórica, a gestão sinalizará a partida para conferência. Verifique o aviso com uma cópia da data correspondente.

A migração `0013_restore_last_publication` preserva a divulgação de cópias anteriores à coluna `last_published`. Ela usa a publicação original apenas quando a última está ausente. Em uma restauração antiga, valide a cópia antes de migrar e confira novamente o inventário, a escalação e o placar depois de migrar.

Uma nova publicação exige que os serviços web e de túnel do MyFinances estejam ativos e que a consulta HTTP local responda com código entre 200 e 499. Se a verificação falhar antes da troca, a ativação fica interrompida. Se falhar depois da liberação da gestão, confira o estado dos serviços. A verificação também ocorre nas novas tentativas com a versão já ativa.

Se o SHA já estiver ativo, a repetição confere os três ZIPs recebidos e exige que o manifesto seja idêntico ao arquivo `.publication-checksums` da versão ativa, inclusive execução e tentativa. Um registro ausente ou divergente interrompe o comando sem reinstalar arquivos nem reiniciar serviços. Confira os artefatos originais da execução instalada. Com a identidade confirmada, o processo verifica a API, o timer de backup, as rotas pública e administrativa e os serviços do MyFinances. Uma verificação malsucedida encerra o comando com erro.

Antes da troca e ao verificar a versão ativa, o auxiliar confere os módulos de servidor, ativação, migração e backup da API, os dois `index.html` e os arquivos locais indicados por `script` e `link`. Cada site precisa de entradas JavaScript e CSS. Se aparecer **Instalação incompleta**, confira o arquivo indicado e os artefatos originais. Repetir a publicação do SHA ativo apenas verifica a instalação. O comando não recompõe arquivos ausentes.

O script de ativação exige o módulo `api/dist/activation.js` na versão candidata. Enquanto o diretório `/run/inimigos-do-gol-activating` existir, a API responde com HTTP 503 nas rotas de gestão e autenticação. As consultas públicas e a verificação de saúde continuam disponíveis assim que a API inicia. O script confere o bloqueio e ativa o agendamento de backup antes de liberar a gestão. Depois da liberação, falhas nas verificações externas não restauram o banco automaticamente.

Se uma interrupção deixar o diretório de ativação presente, confirme que não há publicação em andamento, confira a versão ativa, a integridade do banco, a saúde da API e o timer de backup. Resolva qualquer falha ou conclua a recuperação antes de liberar a gestão com `sudo rmdir /run/inimigos-do-gol-activating`. Confirme que a consulta administrativa sem sessão voltou a responder com HTTP 401.

A migração `0008_player_revision` inicia os cadastros existentes na revisão zero. Após a atualização, recarregue as abas da gestão abertas antes da publicação para enviar as revisões exigidas pela API ao editar jogadores e partidas.

No Windows, configure o destino com `$env:IDG_SSH_TARGET = 'usuario@servidor'` ou informe o destino quando solicitado. Use um acesso SSH já configurado. Para publicar, informe o SHA da execução aprovada e a pasta dos quatro ZIPs. A ação `Verificar` permite conferir os arquivos sem conexão SSH. A ação `Publicar` repete essa verificação antes de transferir os arquivos. O atalho de atualização da home usa o mesmo procedimento para ativar uma versão completa do CI.

```powershell
.\deploy\publicar.ps1 -Acao Verificar -Versao $sha -Artefatos $pastaDosZips
.\deploy\publicar.ps1 -Acao Publicar -Versao $sha -Artefatos $pastaDosZips
```

A mesma ferramenta aceita `Diagnosticar`, `Preparar`, `Firewall` e `HTTPS`. A ação `Preparar` usa a versão já ativa e prepara uma instalação exclusiva do Caddy na VPS compartilhada descrita neste guia. A ação `Firewall` instala o serviço de ingresso IPv4 do IDG para a configuração de iptables da OCI. Execute essa ação somente se a VPS usar a regra de rejeição prevista no script e precisar das duas liberações locais. A ação `HTTPS` inicia ou recarrega o Caddy depois de configurados os domínios e o ingresso.

## 4. DNS e HTTPS

Configure os registros dos dois domínios para a VPS e confirme o ingresso TCP nas portas 80 e 443. Em uma VPS nova sem proxy web, instale o Caddy com `sudo apt-get update` e `sudo apt-get install --no-install-recommends caddy`. Instale os blocos de `deploy/Caddyfile` em `/etc/caddy/Caddyfile`. Se já houver um Caddy compartilhado, faça uma cópia da configuração em uso e acrescente os blocos do IDG usando o import ou arquivo dedicado existente. Valide a configuração antes de iniciar o serviço pela primeira vez ou recarregá-lo.

```sh
sudo caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile
sudo systemctl enable --now caddy
sudo systemctl reload caddy
curl -fsS https://inimigosdogol.com.br/api/health
curl -fsS https://gestao.inimigosdogol.com.br/api/health
curl -fsS https://inimigosdogol.com.br/api/public/season
curl -o /dev/null -w '%{http_code}\n' https://inimigosdogol.com.br/api/admin/players
curl -o /dev/null -w '%{http_code}\n' https://gestao.inimigosdogol.com.br/api/admin/players
curl -o /dev/null -w '%{http_code}\n' https://gestao.inimigosdogol.com.br/api/public/season
```

Os códigos esperados nas três últimas consultas são 404, 401 e 404. Confirme o certificado TLS, o acesso por navegador em ambos os domínios, login e logout da gestão, URLs profundas das SPAs e a disponibilidade do sistema compartilhado. Se a configuração web falhar, restaure a configuração Caddy anterior e recarregue após validação.

## 5. Backup diário e restauração

O timer executa o backup via SQLite Online Backup API, inclusive enquanto a API estiver em operação. O arquivo inclui as fotos armazenadas no SQLite. Além de `integrity_check` e `foreign_key_check`, a verificação confere as migrações, tabelas, colunas, índices, referências e configuração inicial. Também verifica os campos JSON e a correspondência entre participantes e avaliações das partidas finalizadas. O comando `verify` admite uma instalação ainda sem administrador. Para restaurar dados operacionais, use `verify-restore` antes das migrações. Ele exige uma conta administrativa com credenciais e compara as contagens quando informado o inventário.

A verificação também compara data e temporada, placar ao vivo e participantes, escalação confirmada e última publicação, parâmetros de força, sequência de participações e cadastro. Resultados provisórios podem ter placar incompleto, mas precisam conter os campos usados pelo editor. Se a verificação apontar uma partida ou um atleta, preserve a cópia original, confira o registro em ambiente isolado e escolha uma cópia válida antes de prosseguir. A verificação não reescreve o histórico.

O verificador confere as posições do cadastro, as situações e revisões das partidas e a correspondência entre a seleção e os vínculos dos atletas. Também aplica as regras do editor ao motivo de cancelamento e à chave de criação, que pode estar ausente em registros antigos. A confirmação de backup externo, quando preenchida, exige data e hora ISO válidas com fuso. A API trata uma data inválida como confirmação desconhecida e exibe o lembrete.

Para o modelo vigente, a verificação reproduz forças, desempenho e ratings em ordem cronológica. Confere a nota inicial fixa durante a coleta e, havendo referência posterior, calcula a média dos ativos com experiência suficiente na função até a partida anterior. A amostra individual da data prevalece sobre a lista da partida. Na 0009, vale a data que a migração 0010 atribuirá às amostras das partidas finalizadas. A avaliação pode ser a única fonte de IDs em cópias antigas. Sem referência histórica para a média, conserva-se a nota registrada. Versões anteriores do modelo passam pelas verificações estruturais e de continuidade.

Também são conferidas as revisões dos jogadores, as estimativas anuais, as atuações gravadas dos goleiros fixos e a correspondência dos conjuntos de IDs da estreia, independentemente da ordem. Cada publicação exige jogadores cadastrados, inclusive inativos, e forças compatíveis com os ratings e parâmetros da própria divulgação. A seleção pode ter mudado desde a publicação original. Em cópias de 0003 a 0012 com a última divulgação nula, a publicação original válida serve de referência para a migração 0013. Em partidas confirmadas, a data e a escalação precisam coincidir com essa referência.

Guarde o inventário apresentado no log do backup ou no nome do download manual. Por exemplo, `a3-j17-p0` indica três administradores, 17 jogadores e zero partidas. Na restauração, informe as contagens esperadas da cópia escolhida. Para uma cópia antiga sem inventário, omita o argumento e confira manualmente as contagens apresentadas antes de prosseguir.

```sh
sudo systemctl start inimigos-do-gol-backup.service
sudo journalctl -u inimigos-do-gol-backup.service -n 20 --no-pager
sudo systemctl list-timers inimigos-do-gol-backup.timer
sudo ls -lh /var/backups/inimigos-do-gol/
```

A cópia externa será realizada manualmente pelo administrador. Na gestão, abra **Configurações → Backup manual**, baixe o arquivo SQLite e armazene-o em local privado independente da VPS, com acesso restrito e criptografia em repouso. Após guardar a cópia, marque a confirmação no painel. A confirmação fica registrada no banco e a gestão avisa quando completar mais de 30 dias sem uma cópia externa confirmada. O download, por si só, não comprova que o arquivo foi guardado fora do servidor. Defina a retenção das cópias externas e monitore o espaço ocupado pelas cópias locais.

Para a validação, em uma sessão root, crie um diretório isolado com permissões privadas, copie um arquivo de backup para ele e utilize uma porta local livre. Preserve o ambiente de produção e o arquivo original.

```sh
(
set -e
set -a
source /etc/inimigos-do-gol/api.env
set +a
restore=$(mktemp -d /var/lib/inimigos-do-gol/restore.XXXXXXXX)
chown inimigos-do-gol:inimigos-do-gol "$restore"
install -o inimigos-do-gol -g inimigos-do-gol -m 0600 /caminho/backup-verificado.sqlite "$restore/restored.sqlite"
export DATABASE_PATH="$restore/restored.sqlite" PORT=3138
read -r -p 'Inventário esperado (aN-jN-pN): ' inventory
runuser -u inimigos-do-gol --preserve-environment -- /opt/inimigos-do-gol/node/bin/node /srv/inimigos-do-gol/current/api/dist/db/backup-cli.js verify-restore "$DATABASE_PATH" ${inventory:+"$inventory"}
read -r -p 'Contagens conferidas? Digite sim para iniciar o teste: ' confirmed
[[ "$confirmed" == sim ]] || exit 1
runuser -u inimigos-do-gol --preserve-environment -- /opt/inimigos-do-gol/node/bin/node /srv/inimigos-do-gol/current/api/dist/db/migrate.js
runuser -u inimigos-do-gol --preserve-environment -- /opt/inimigos-do-gol/node/bin/node /srv/inimigos-do-gol/current/api/dist/server.js
)
```

Em outro terminal, consulte `http://127.0.0.1:3138/api/health` e `/api/public/season` com Host `inimigosdogol.com.br`. Use a instância isolada para conferir a autenticação, jogadores, resultados e estatísticas. Utilize somente nela dados sintéticos para testar gravações e correções. Ao concluir, encerre o processo isolado com Ctrl+C, guarde apenas os resultados da validação e elimine a cópia de teste conforme a retenção definida. Confira novamente a saúde e os dados da instância de produção.

Para recuperação de produção fora do rollback automático, pare o serviço e o timer exclusivos da IDG, confirme a integridade de uma cópia, preserve o conjunto de arquivos SQLite atual (banco, WAL, SHM) em local reservado e instale a cópia verificada como `production.sqlite` com proprietário e modo 0600 corretos. Ative a versão do código compatível com o backup, aplique migrações se aplicável e inicie a API e o timer. Valide ambos os domínios.

### Recuperação em uma VPS nova

Se a VPS e os dados locais forem perdidos, prepare a nova infraestrutura conforme as seções 1 e 2, recupere o código no GitHub e utilize os artefatos Linux de uma versão compatível com a cópia externa (ou gere-os novamente pelo CI). Transfira o arquivo SQLite guardado pelo administrador para um diretório privado na nova VPS. Execute `backup-cli.js verify-restore CAMINHO INVENTÁRIO` e valide uma restauração isolada conforme o procedimento acima. Somente após conferir os dados e o login, instale a cópia verificada como `/var/lib/inimigos-do-gol/production.sqlite` com proprietário `inimigos-do-gol` e modo 0600 e execute a ativação para aplicar as migrações.

O SQLite contém jogadores, fotos, partidas, avaliações, configurações e a conta administrativa, incluindo a senha protegida por hash. A conta existente permite entrar com a senha original sem novo provisionamento. Recrie a configuração privada de ambiente e preserve o segredo Better Auth em um cofre separado do banco. Se o segredo anterior tiver sido perdido, gere um novo para invalidar as sessões antigas. Reconfigure DNS e HTTPS na infraestrutura nova e valide a restauração antes de retomar os registros.

## 6. Medições e aprovação

Na VPS, registre o consumo do sistema em repouso, da API em repouso e durante as consultas públicas, prévia de escalação, finalização e correção de partidas. Faça os testes de gravação no ambiente restaurado isolado. Colete memória do processo (RSS), memória disponível do servidor, espaço livre e tamanho dos dados e artefatos antes e durante os fluxos.

```sh
free -m
df -h /
sudo du -sh /srv/inimigos-do-gol /var/lib/inimigos-do-gol /var/backups/inimigos-do-gol
systemctl show inimigos-do-gol.service -p MainPID -p MemoryCurrent -p MemoryPeak
ps -C node -o pid,rss,etime,comm
```

Conclua a publicação somente quando os fluxos de registro e consulta em celular e desktop estiverem aprovados, a restauração verificada, o backup externo disponível, a capacidade compatível com a VPS e o serviço compartilhado saudável. Registre o SHA, a execução do CI, as evidências da produção e a aprovação QA no roadmap.

## 7. Aprovação da calibração

Em **Gestão → Configurações**, consulte o modelo vigente, a quantidade de partidas válidas e a comparação cronológica da força estimada com o resultado observado. A aprovação depende da revisão de pelo menos dez partidas reais finalizadas e da validação dos parâmetros. Se houver ajustes, versione o modelo, atualize as explicações, valide o reprocessamento em uma cópia isolada do banco e implante a versão aprovada.

Somente após a aprovação do responsável, registre no roadmap a versão, a análise das partidas reais e a aprovação obtida. Configure `CALIBRATION_APPROVED_MODEL_VERSION` no arquivo privado de ambiente com a versão aprovada e reinicie somente o serviço IDG. Verifique a disponibilidade na gestão para uma rodada posterior à décima partida. A ausência do valor, uma versão divergente ou menos de dez partidas anteriores bloqueiam o endpoint de sugestão mesmo com sessão administrativa. A montagem manual permanece disponível.

Durante os testes, use a aprovação simulada exclusivamente em bancos isolados. A configuração de produção deverá ficar sem a variável até a validação da amostra real.
