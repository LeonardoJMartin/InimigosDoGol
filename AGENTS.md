# Regra permanente para correções de falhas

Aplica-se a todo o repositório, inclusive às correções feitas diretamente na `main`.

1. Para cada falha, descreva a entrada, o comportamento observado e o resultado esperado.
2. Antes de corrigir o código, crie ou amplie um teste automatizado da suíte normal que reproduza o cenário.
3. Execute o teste na revisão com defeito e confira a asserção que falhou. Se passar, refine a reprodução. Erros de ambiente, compilação, dependências ou preparação dos dados não comprovam a falha.
4. Implemente a correção. Se ela já existir, reproduza o passo 3 em uma cópia isolada da revisão anterior, levando apenas os testes necessários.
5. Execute o mesmo teste na versão corrigida. Se precisar alterar o teste, repita a comparação nas duas versões. Mantenha o cenário na suíte.
6. Execute `pnpm check` e os testes de publicação definidos em [ci.yml](.github/workflows/ci.yml). Registre por falha a revisão anterior, o teste, o comando, o erro observado e o resultado após a correção. Use o PR ou um registro versionado, como no [exemplo das sete falhas](docs/regressao-65f7279.md).
7. Só publique com evidência de cada reprodução, suíte completa aprovada e CI verde no commit dos artefatos. Se faltar evidência, informe a pendência e mantenha a publicação bloqueada.

Use bancos descartáveis e serviços locais para reproduzir defeitos. Preserve os dados de produção e as alterações de trabalho do usuário.
