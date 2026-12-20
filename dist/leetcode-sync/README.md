# LeetCode Sync

Extensão para Google Chrome (Manifest V3) que envia **automaticamente** para um repositório
seu no GitHub cada solução que recebe **Accepted** no [leetcode.com](https://leetcode.com/).

- Sem servidor próprio, sem backend, sem VS Code: tudo acontece no seu navegador.
- Envia **exatamente** o código que recebeu Accepted (veja [Como a captura funciona](#como-a-captura-funciona)).
- Organiza os arquivos por linguagem: `Python/0001-two-sum.py`, `JavaScript/0217-contains-duplicate.js`…
- Usa um **Fine-grained Personal Access Token** restrito a **um único repositório**.

---

## Sumário

1. [Instalação (Developer Mode → Load unpacked)](#1-instalação)
2. [Criar o repositório no GitHub](#2-criar-o-repositório-no-github)
3. [Criar o Fine-grained Personal Access Token](#3-criar-o-fine-grained-personal-access-token)
4. [Configurar a extensão](#4-configurar-a-extensão)
5. [Uso no dia a dia](#5-uso-no-dia-a-dia)
6. [Atualizar a extensão](#6-atualizar-a-extensão)
7. [Segurança](#7-segurança)
8. [Como a captura funciona](#como-a-captura-funciona)
9. [Confiabilidade (fila, retentativas, duplicidade)](#confiabilidade)
10. [Estrutura do projeto](#estrutura-do-projeto)
11. [Testes](#testes)
12. [Solução de problemas](#solução-de-problemas)

---

## 1. Instalação

1. Extraia o arquivo `leetcode-sync.zip` numa pasta **permanente** (ex.: `Documentos\leetcode-sync`).
   O Chrome carrega a extensão a partir dessa pasta; se ela for apagada, a extensão para de funcionar.
2. Abra `chrome://extensions` no Chrome.
3. Ative **Modo do desenvolvedor** (*Developer mode*), no canto superior direito.
4. Clique em **Carregar sem compactação** (*Load unpacked*).
5. Selecione a pasta `leetcode-sync` (a que contém o arquivo `manifest.json`).
6. A extensão aparece na lista e a página de configurações abre sozinha.
7. (Opcional) Clique no ícone de quebra-cabeça da barra do Chrome e **fixe** o LeetCode Sync.

Requisito: Chrome 111 ou mais recente.

## 2. Criar o repositório no GitHub

1. Acesse <https://github.com/new>.
2. Nome sugerido: `leetcode-solutions`.
3. Escolha **Private** se não quiser que as soluções fiquem públicas.
4. Pode marcar **Add a README file** (recomendado). Repositórios vazios também funcionam:
   o primeiro envio cria a branch padrão.

## 3. Criar o Fine-grained Personal Access Token

> O token é criado **por você**, no GitHub, e colado **somente** na página de configurações da
> extensão. Nunca compartilhe o token com ninguém, nem cole em chats ou issues.

1. Abra <https://github.com/settings/personal-access-tokens/new>
   (GitHub → foto do perfil → **Settings** → **Developer settings** → **Personal access tokens** →
   **Fine-grained tokens** → **Generate new token**).
2. **Token name:** `LeetCode Sync`.
3. **Expiration:** 90 dias ou menos (quando expirar, gere outro e cole na extensão).
4. **Resource owner:** a sua conta pessoal (não escolha uma organização).
5. **Repository access:** **Only select repositories** → selecione **apenas** `leetcode-solutions`.
   Não use *All repositories*.
6. **Permissions → Repository permissions:**
   | Permissão | Nível |
   |-----------|-------|
   | **Contents** | **Read and write** |
   | **Metadata** | **Read-only** (o GitHub adiciona automaticamente) |

   Todas as outras ficam em **No access**. Não adicione nenhuma permissão de conta (*Account permissions*).
7. Clique em **Generate token** e copie o valor (começa com `github_pat_`). Ele só aparece uma vez.

A extensão **recusa tokens clássicos** (`ghp_…`), porque eles dão acesso a todos os seus repositórios.

## 4. Configurar a extensão

1. Clique no ícone da extensão → **Configurar GitHub** (ou clique com o botão direito no ícone → **Opções**).
2. Preencha:
   | Campo | Exemplo | Padrão |
   |-------|---------|--------|
   | Usuário do GitHub | `seu-usuario` | — |
   | Nome do repositório | `leetcode-solutions` | — |
   | Branch de destino | `main` | `main` |
   | Diretório raiz (opcional) | vazio ou `leetcode-solutions` | vazio (raiz do repo) |
   | Novo token | `github_pat_…` | — |
   | Sincronização automática | ligada | ligada |
   | Sobrescrever arquivos existentes | ligada | ligada |
   | Criar README.md nas pastas | ligada | ligada |
   | Linguagem padrão | Python | Python |
   | Pastas por linguagem | ex.: `C++` → `cpp` | nome da linguagem |
3. Clique em **Salvar**. A extensão testa a conexão automaticamente e mostra:
   - ✓ `Conectado a usuario/leetcode-solutions (branch main)`, ou
   - o erro exato (token inválido, repositório não encontrado, branch inexistente…).
4. O campo do token é limpo depois de salvo e o token **nunca é mostrado de novo**. Para trocar,
   cole um novo e salve.

### Estrutura gerada no repositório

```
leetcode-solutions/
├── README.md
├── Python/
│   ├── README.md
│   ├── 0001-two-sum.py
│   ├── 0217-contains-duplicate.py
│   └── 0242-valid-anagram.py
├── JavaScript/
├── TypeScript/
├── Java/
├── CPP/
└── SQL/
```

- Nome do arquivo: `NNNN-slug.ext` (número do LeetCode com zeros à esquerda + slug normalizado).
- O arquivo contém **exatamente** o código aceito, sem cabeçalhos adicionados. Os metadados
  (título, runtime, memória e links do problema e da submissão) vão na **mensagem do commit**.
- Os `README.md` são criados uma única vez, só se ainda não existirem.

## 5. Uso no dia a dia

1. Abra um problema em `https://leetcode.com/problems/...` (logado na sua conta).
2. Escreva a solução normalmente no editor do LeetCode.
3. Clique em **Submit**.
4. Quando o resultado for **Accepted**, aparece um aviso no canto da página:
   *Accepted detectado → Sincronizando… → Sincronizado com sucesso* (com link para o arquivo).
5. Se o resultado for Wrong Answer, TLE, Runtime Error etc., aparece *Solução não aceita* e **nada é enviado**.

O ícone da extensão também mostra o estado: `…` sincronizando, `✓` sucesso, `!` aviso, `✕` erro.

### Popup

| Item | O que mostra |
|------|--------------|
| Status da conexão | Conectado / Sem token / Repositório não configurado / Erro de acesso |
| Repositório e branch | `usuario/repo` (link) e a branch |
| Linguagem atual | Linguagem do editor na aba atual (ou a padrão) |
| Sincronização automática | Interruptor liga/desliga |
| Resultado da última operação | Sincronizando, sucesso, erro de autenticação, erro de conexão, não aceita, código não encontrado, repositório não configurado… |
| Último exercício sincronizado | Número, título, caminho e link no GitHub |
| **Sincronizar agora** | Envia a sua submissão **Accepted mais recente** do problema aberto (plano B manual) |
| **Testar conexão** | Verifica token, repositório e branch |
| **Configurar GitHub** | Abre as configurações |
| **Desconectar** | Apaga o token deste navegador |

## 6. Atualizar a extensão

1. Substitua o conteúdo da pasta da extensão pelos arquivos da nova versão
   (mantenha a **mesma pasta**, assim as configurações e o token são preservados).
2. Em `chrome://extensions`, clique no ícone **↻ (Recarregar)** do card do LeetCode Sync.
3. **Recarregue as abas do LeetCode** que estavam abertas (F5), para que os novos content scripts sejam carregados.

Se você remover a extensão e carregá-la de novo, o Chrome apaga os dados dela: será preciso configurar o token outra vez.

---

## 7. Segurança

### O que a extensão pede ao Chrome

| Permissão | Para quê |
|-----------|----------|
| `storage` | Guardar configurações, token, fila e histórico localmente |
| `alarms` | Agendar novas tentativas após falhas temporárias |
| `host_permissions: https://api.github.com/*` | Chamar a GitHub REST API |
| content scripts em `https://leetcode.com/*` | Detectar submissões no LeetCode |

- **Não** usa `<all_urls>`, `tabs`, `cookies`, `webRequest`, `scripting`, `notifications` nem permissões opcionais.
- O acesso ao `leetcode.com` vem só dos content scripts declarados; por isso `https://leetcode.com/*`
  **não** precisa estar em `host_permissions` (seria uma permissão a mais sem necessidade).
- Uma CSP restringe as páginas da extensão a `connect-src https://api.github.com`: mesmo um bug
  não consegue enviar dados para outro host.
- Sem bibliotecas de terceiros, sem código remoto, sem `eval`/`innerHTML`.

### O token

- Fine-grained, restrito a **um** repositório, com **Contents: Read and write** + **Metadata: Read-only**.
- Salvo **apenas** em `chrome.storage.local`, no seu computador.
- Enviado **apenas** para `https://api.github.com`, no cabeçalho `Authorization`.
- Nunca é exibido na interface, nunca vai para logs nem mensagens de erro (os logs passam por um filtro que
  remove qualquer coisa parecida com um token).
- Nunca é lido pelos content scripts nem fica acessível às páginas do LeetCode. A extensão também
  tenta restringir o storage a contextos confiáveis (`setAccessLevel`) quando o Chrome permite.
- **Desconectar** apaga o token; **Apagar todos os dados** apaga tudo (token, configurações, fila e histórico).

> ⚠️ **Limitações importantes (leia):**
> `chrome.storage.local` **não é criptografado**. Ele é isolado dos sites, mas fica no seu perfil do
> Chrome, em disco. Quem tiver acesso ao seu usuário do computador, ao perfil do Chrome, a um malware
> na máquina ou a código com privilégios no navegador pode conseguir ler o token. Nenhuma extensão
> consegue garantir proteção absoluta nesses cenários.
> Por isso: use um token restrito a **um** repositório, com **validade curta**, e se suspeitar de algo
> **revogue-o** em <https://github.com/settings/tokens?type=beta>.

### O código enviado

- Só é enviado o que o **próprio LeetCode** registra como Accepted (`statusCode 10`).
- O código vem da submissão registrada no LeetCode, não do editor (que pode ter sido alterado depois).
- Mensagens forjadas na página não conseguem fazer a extensão enviar código não aceito: tudo é
  reconfirmado na API do LeetCode antes de ir para a fila.

---

## Como a captura funciona

O editor do LeetCode é o **Monaco Editor** (confirmado na página: `window.monaco` com modelos de
código). Ler o editor **não é confiável** para este objetivo: você pode editar o código depois do Submit,
o LeetCode mantém vários modelos (um por linguagem) e a estrutura interna muda com frequência.
Seletores CSS são ainda mais frágeis. Por isso a extensão usa três camadas, nenhuma baseada em CSS:

1. **Interceptação da rede (page hook, MAIN world).** Um script injetado no contexto da página
   (`world: "MAIN"`, `document_start`) envolve `fetch` e `XMLHttpRequest` e observa só duas URLs:
   - `POST /problems/<slug>/submit/` → o corpo da requisição contém o **código exato submetido**
     (`typed_code`), a linguagem e o slug; a resposta traz o `submission_id`.
   - `GET /submissions/detail/<id>/check/` → o **veredito** (`status_code`/`status_msg`).
   Funciona em navegação SPA, pois o hook vale para a página inteira e o slug vem da URL do submit,
   não da barra de endereço. O botão *Run* (`interpret_solution`) é ignorado.
2. **Confirmação na API do LeetCode (content script, mundo isolado).** Ao ver o Accepted, o content
   script consulta a GraphQL do LeetCode com a sua própria sessão (`submissionDetails`), confirma
   `statusCode = 10` e usa o **código armazenado pelo LeetCode** para aquela submissão. Depois busca
   o número e o título do problema (`question(titleSlug)`).
   - Se a GraphQL falhar, o plano B confirma o veredito no endpoint `/check/` e usa o corpo exato
     capturado do submit. Sem confirmação, nada é enviado.
   - Se o hook não perceber o resultado em 12 s (ex.: o site mudou a forma de consultar), o content
     script consulta o `/check/` sozinho.
3. **Sincronização manual.** O botão **Sincronizar agora** busca a submissão Accepted mais recente do
   problema aberto (`questionSubmissionList`) e passa pela mesma confirmação.

O Monaco só é consultado para mostrar a *linguagem atual* no popup, nunca para escolher o código.

## Confiabilidade

- **Identificação única:** cada submissão é identificada pelo `submission_id` do LeetCode.
- **Duplicidade:** submissões já sincronizadas são ignoradas; antes de cada `PUT` a extensão compara o
  SHA do blob Git do arquivo remoto com o do código, então um código idêntico **não gera commit**.
- **Fila persistente** em `chrome.storage.local`: nenhum evento se perde se o service worker for encerrado.
- **Reinício do Chrome no meio do envio:** jobs em andamento voltam para a fila ao iniciar; graças à
  comparação de SHA, se o envio já tinha acontecido o job termina como “já atualizado”, sem commit duplicado.
- **Retentativas** com backoff exponencial (30 s, 1 min, 2 min… até 30 min; máx. 6 tentativas) para
  falhas de rede, timeouts e erros 5xx.
- **Rate limit:** respeita `Retry-After` e `X-RateLimit-Reset`.
- **Branch:** verificada antes de cada envio; repositório vazio é tratado.
- **Conflitos:** se o arquivo mudou entre a leitura e a escrita (409/422), relê o SHA e tenta de novo.
- **Erros de configuração** (token, permissão, repositório, branch): o job fica **guardado** na fila e é
  reenviado automaticamente quando você corrige as configurações (ou pelo botão *Tentar de novo*).

## Estrutura do projeto

```
leetcode-sync/
├── manifest.json                 Manifest V3
├── icons/                        Ícones (gerados por scripts/make-icons.mjs)
├── src/
│   ├── background/               Service worker: GitHub + fila (não conhece o LeetCode)
│   │   ├── service-worker.js     Mensagens, alarmes, badge, teste de conexão
│   │   ├── sync-queue.js         Fila persistente, retentativas, deduplicação, recuperação
│   │   ├── sync-service.js       Envio de uma solução (branch, sha, create/update, READMEs)
│   │   └── github-api.js         Cliente mínimo da GitHub REST API
│   ├── content/                  LeetCode (não conhece o GitHub nem o token)
│   │   ├── page-hook.js          MAIN world: intercepta submit/check
│   │   ├── leetcode-client.js    GraphQL/REST do LeetCode + verificação do Accepted
│   │   ├── content.js            Orquestra a detecção e fala com o service worker
│   │   └── toast.js              Aviso na página (Shadow DOM)
│   ├── popup/                    Popup
│   ├── options/                  Página de configurações
│   ├── shared/                   Constantes, caminhos, linguagens, storage, validação, logger
│   └── ui/theme.css              Tema escuro compartilhado
├── tests/                        Testes automatizados (node:test)
└── scripts/                      Validação, ícones e empacotamento
```

## Testes

Requer Node.js 20+ (apenas para rodar os testes; a extensão não precisa de Node).

```powershell
npm test            # testes offline (GitHub e LeetCode simulados)
npm run test:live   # 2 testes contra o api.github.com real (token falso, sem credenciais)
npm run validate    # verifica manifest, permissões, sintaxe e procura segredos no código
npm run package     # valida e gera dist/leetcode-sync.zip
```

### O que foi testado automaticamente

| # | Cenário | Como foi testado | Resultado |
|---|---------|------------------|-----------|
| 1 | Accepted em Python | Simulado: hook + content script + GitHub falso | Passou |
| 2 | Accepted em JavaScript (via XHR, com Unicode) | Simulado | Passou |
| 3 | Wrong Answer | Simulado: nada é enfileirado; o service worker também recusa | Passou |
| 4 | Submissão repetida | Simulado: mesmo id ignorado; mesmo código sem commit; chegadas simultâneas | Passou |
| 5 | Arquivo já existente | Simulado: atualiza com sha; sem sobrescrita não altera; conflito 409 | Passou |
| 6 | Token inválido | **Real** contra api.github.com (token falso → 401) + simulado | Passou |
| 7 | Repositório inexistente | Simulado (404) + branch inexistente + repositório vazio | Passou |
| 8 | Falha de conexão | **Real** (conexão recusada) + simulado (retentativa, timeout, rate limit) | Passou |
| 9 | Navegação SPA entre problemas | Simulado: duas submissões em problemas diferentes no mesmo contexto | Passou |
| 10 | Reinício durante a sincronização | Simulado: job “processing” retomado; sem commit duplicado | Passou |

### O que precisa de validação manual (não foi possível testar aqui)

Os testes acima **simulam** o LeetCode e o GitHub. Eles não substituem um teste real, porque eu não
tenho (nem devo ter) acesso às suas contas. Valide uma vez, depois de instalar:

1. Configure o token e clique em **Testar conexão** → deve aparecer *Conectado*.
2. Submeta uma solução **Python** correta → o arquivo deve aparecer em `Python/NNNN-slug.py`.
3. Submeta uma solução **JavaScript** correta → `JavaScript/NNNN-slug.js`.
4. Submeta uma solução **errada** → aviso *Solução não aceita*, nenhum commit.
5. Submeta de novo o **mesmo código** → *Já estava atualizado*, nenhum commit novo.
6. Navegue para outro problema pelos links do LeetCode (sem F5) e submeta → arquivo correto.
7. Teste **Sincronizar agora** no popup.
8. Feche o Chrome logo após um Accepted e reabra → a sincronização termina sozinha.

Pontos que só um teste real confirma: os nomes exatos dos campos da GraphQL do LeetCode
(`submissionDetails`, `question`, `questionSubmissionList`) e o formato atual das URLs de submit/check.
Eles foram escritos com base no funcionamento conhecido do site; se o LeetCode mudar algo, o aviso
*Código não encontrado* aparece e **nada é enviado** (falha segura). Nesse caso, abra o console do
service worker em `chrome://extensions` → *Inspecionar visualizações: service worker*.

## Solução de problemas

| Mensagem | Causa provável | O que fazer |
|----------|----------------|-------------|
| Repositório não configurado | Usuário/repo ou token ausentes | Abra *Configurar GitHub* |
| Erro de autenticação | Token inválido, expirado ou revogado | Gere um novo token e salve |
| Token sem permissão de escrita | Falta *Contents: Read and write* | Edite o token no GitHub |
| Repositório não encontrado | Nome errado ou repo fora do escopo do token | Confira o nome e o *Repository access* do token |
| Branch de destino não encontrada | A branch não existe | Crie a branch ou mude para a padrão (ex.: `main`) |
| Erro de conexão | Sem internet / GitHub fora do ar | Nada: a extensão tenta de novo sozinha |
| Limite de requisições | Rate limit da API | Nada: espera o reset e continua |
| Código não encontrado | O LeetCode mudou a API ou você não está logado | Recarregue a página; use *Sincronizar agora* |
| Solução não aceita | O resultado não foi Accepted | Nada foi enviado |
| Nada acontece após o Submit | Página aberta antes de instalar/atualizar a extensão | Recarregue a aba do LeetCode |

Limitações conhecidas: suporta apenas `leetcode.com` (não `leetcode.cn`) e problemas em
`/problems/<slug>/` (submissões feitas dentro de páginas de *contest* não são capturadas
automaticamente; use *Sincronizar agora* na página do problema).
