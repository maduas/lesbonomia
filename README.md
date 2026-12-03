# Lesbonomia

App de finanças pessoais para organizar o mês, quitar dívidas e montar uma reserva.
Funciona no navegador, no computador e no celular (dá para instalar como app), inclusive sem internet.

Seus dados ficam **no seu aparelho** (localStorage). Se você fizer login, eles também são guardados
na sua conta do Supabase para usar em mais de um aparelho e para dividir as contas da casa.

## O que tem

| Aba | Para quê |
|---|---|
| **Painel** | Saldo hoje, quanto ainda entra, quanto falta pagar, sobra prevista, quanto você deve, alertas, próximas contas e qual cartão usar hoje |
| **Contas do mês** | Tudo que entra e sai no mês, com o "saldo depois" de cada linha; botões "recebi/paguei" (inclusive pagamento parcial); ordem sugerida quando o dinheiro não dá |
| **Cartões** | Limite comprometido, próximas 6 faturas, compras parceladas, melhor dia de compra |
| **Gastos** | Anexe a fatura (PDF, CSV ou OFX): o app lê **no próprio aparelho**, separa por categoria e por pessoa e compara com seus tetos |
| **Casa** | Contas da casa divididas com quem mora com você, com acerto do mês e arquivo da conta |
| **Dívidas** | Empréstimos em ordem de juros (método avalanche) |
| **Planejar e guardar** | Raio-x do mês, regra 50/30/20, reserva de emergência, metas e dicas |
| **Saldo e renda** | Contas/carteiras, salário, entradas avulsas, login, backup |

O Lesbonomia não recomenda investimentos específicos.

## Como abrir

**No computador, sem instalar nada:** dê dois cliques no `index.html`.
Tudo funciona e fica salvo no navegador. Só o **login/sincronização** não funciona assim
(o navegador bloqueia essa parte em arquivos locais) — para isso use o endereço do GitHub Pages.

**Pelo GitHub Pages (recomendado):**

1. Suba esta pasta para um repositório no GitHub.
2. No repositório: *Settings → Pages → Build and deployment → Source: Deploy from a branch*,
   escolha a branch `main` e a pasta `/ (root)`. Salve.
3. Em um ou dois minutos o app estará em `https://SEU-USUARIO.github.io/NOME-DO-REPOSITORIO/`.

> Se o repositório for público, o código fica público — mas **seus dados não**: eles nunca vão para o
> repositório. A chave do Supabase que fica no `js/config.js` é pública por natureza; quem protege os
> dados são as regras de segurança (RLS) do banco.

## Instalar no celular

- **iPhone (Safari):** abra o endereço do app → botão *Compartilhar* → *Adicionar à Tela de Início*.
- **Android (Chrome):** abra o endereço → menu ⋮ → *Instalar app* (ou *Adicionar à tela inicial*).

Depois de aberto uma vez com internet, o app funciona offline. O que você mudar sem internet fica
salvo no aparelho e sobe sozinho quando a conexão voltar (aparece "Alterações pendentes" no topo).

## Backup

Em **Saldo e renda → Backup**:

- **Baixar backup** salva um arquivo `lesbonomia-backup-AAAA-MM-DD.json` com todos os seus dados.
- **Restaurar backup** substitui os dados do aparelho pelos do arquivo.

Guarde o backup num lugar seguro (ele tem suas informações financeiras).
O `.gitignore` bloqueia qualquer `*.json`, para um backup nunca ir parar no git por engano.
Faça um backup antes de trocar de celular, restaurar, ou apagar tudo.

## Login e sincronização (Supabase, plano grátis)

1. Crie uma conta em [supabase.com](https://supabase.com) e um projeto novo (região São Paulo, se houver).
2. No projeto, abra **SQL Editor → New query** e rode, nesta ordem, colando o conteúdo de cada arquivo:
   1. `supabase/01-dados.sql` — tabela dos seus dados, com RLS (cada pessoa só vê a própria linha).
   2. `supabase/02-casa.sql` — tabelas, funções e arquivos da casa compartilhada.
   3. `supabase/03-teste-rls.sql` — **teste** das regras com 3 usuárias fictícias (dono, convidado e
      estranho) e um visitante sem login. Deve terminar com **TODOS OS TESTES PASSARAM**. O teste roda
      dentro de uma transação desfeita no fim (ROLLBACK): nada fica gravado.
3. Em **Project Settings → API** (ou *API Keys*), copie a **Project URL** e a chave **publishable**
   (ou *anon public*). **Nunca** use a chave `service_role`/`secret` no app.
4. Preencha `js/config.js`:
   ```js
   window.LESBO_CONFIG = {
     supabaseUrl: 'https://SEU-PROJETO.supabase.co',
     supabaseKey: 'sb_publishable_...',
     permitirCriarConta: true
   };
   ```
5. Abra o app pelo GitHub Pages, vá em **Saldo e renda → Criar conta** e crie a conta de cada pessoa
   que vai usar (você e quem mora com você). Se o Supabase pedir, confirme pelo e-mail.
6. **Feche a porta:** no Supabase, *Authentication → Sign In / Providers* (ou *Settings*), desligue
   **Allow new users to sign up**. No `js/config.js`, mude para `permitirCriarConta: false` — o botão
   "Criar conta" some.

### Como a sincronização decide

- Nuvem vazia → sobe o que está no aparelho.
- Aparelho que nunca sincronizou com essa conta e já tem dados → o app **pergunta** qual manter.
- Alteração feita offline → tem prioridade e sobe quando a internet voltar.
- Fora isso → vale a versão mais recente.

### Casa compartilhada

Uma pessoa cria a casa (aba **Casa**) e convida a outra pelo e-mail — a convidada precisa já ter conta.
As duas veem e editam as mesmas contas. Se as duas mexerem ao mesmo tempo, o app junta as alterações
(ele guarda só o que você mudou e reaplica por cima da versão mais nova do servidor antes de salvar).
Os arquivos das contas ficam num bucket **privado** (só quem é da casa vê; até 10 MB; PDF ou imagem).
Sua parte de cada conta aparece em **Contas do mês**.

## Publicar uma versão nova sem misturar arquivos velhos

O app usa um service worker "rede primeiro": com internet, sempre busca a versão mais nova; sem
internet, usa a cópia guardada. Os arquivos levam `?v=N` no endereço. Ao mudar qualquer arquivo:

1. Troque `?v=1` por `?v=2` em **todos** os lugares do `index.html`, do `sw.js` e do `manifest.webmanifest`.
2. No `sw.js`, troque `VERSAO = 'lesbonomia-v1'` por `'lesbonomia-v2'`.

## Estrutura

```
index.html            página única
manifest.webmanifest  dados para instalar como app
sw.js                 service worker (offline, rede primeiro)
css/style.css         visual (tema claro e escuro automáticos)
js/config.js          endereço e chave pública do Supabase
js/app.js             estado, cálculos, telas e formulários
js/importar.js        aba Gastos (leitura de PDF/CSV/OFX no aparelho)
js/casa.js            aba Casa
js/sync.js            login e sincronização (módulo ES, supabase-js via esm.sh)
icons/                ícones do app
supabase/             SQL das tabelas, regras de segurança e teste
```

## Privacidade

- Nada de dado financeiro real no repositório, em endereços (URLs) ou em logs.
- As faturas anexadas na aba Gastos são lidas no próprio aparelho e não são enviadas a lugar nenhum.
  A senha de PDF protegido não é guardada.
- **Apagar tudo** (em Saldo e renda) limpa o aparelho e, se você estiver logada, também a sua cópia na nuvem.
