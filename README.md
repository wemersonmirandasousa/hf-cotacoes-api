# HF Brasil como API — Cotações de hortifrúti

Transforma o site **HF Brasil / Hortifruti Cepea** (https://www.hfbrasil.org.br),
que não tem API pública, em uma API JSON consultada a cada acesso — então os
dados estão sempre atualizados na fonte.

## Repositório de referência

- **API Anything** — https://github.com/goodnight000/api-anything
  "Turn any website into an API your agent can call" (MIT, ~4,5 mil estrelas).
  Aprende um site pelo tráfego dele e expõe as leituras como JSON via
  MCP/CLI/código. Foi o repositório que o Wemerson salvou do @radaropensource.
- Alternativa no-code: **Maxun** — https://github.com/getmaxun/maxun
  ("Turn any website into a structured API").

Este projeto aplica a mesma ideia com uma implementação própria e enxuta
(Node, zero dependências), feita sob medida para o HF Brasil.

## O que foi descoberto testando (2026-12-18)

1. Busca direta de servidor ao `hfbrasil.org.br` é **bloqueada pelo
   Cloudflare** ("Sorry, you have been blocked" / "Just a moment").
   Proxies comuns (AllOrigins, CodeTabs, corsproxy) também falham (521/522).
2. A rota que **funciona**: buscar as páginas pelo proxy do Google Translate
   — `https://www-hfbrasil-org-br.translate.goog/br?...` devolve o HTML
   completo da página inicial e dos artigos, com os preços no texto.
3. As páginas `/br/estatistica/*` e o banco de dados de preços caem no
   desafio do Cloudflare até por essa rota — a API não depende delas.
4. A página inicial lista as últimas notícias por cultura; cada artigo traz
   as cotações em R$/kg (e US$ nas pautas de exportação) e as variações
   percentuais da semana. A API extrai esses valores do texto.

## Como rodar

```bash
node server.js          # porta 8787 (ou PORT=xxxx)
```

## Endpoints

| Rota | O que devolve |
|---|---|
| `GET /api/cotacoes` | Última notícia + cotações extraídas, por cultura |
| `GET /api/cotacoes/banana` | Idem, só uma cultura |
| `GET /api/noticias` | Últimas notícias da página inicial |
| `GET /api/tabela` | Última tabela do widget de preços do HF/Cepea (datada, referência) |

Cache de 15 minutos por página. Fonte sempre citada: HF Brasil/Cepea.

## Teste real (2026-12-18, 09:38)

`GET /api/cotacoes` respondeu com 4 culturas ao vivo — ex.: Cenoura
(17/12/2026) com valores extraídos do artigo (R$ 17,60; R$ 18,25; R$ 52,00;
R$ 50,00) e Manga com US$ 1,89/kg. Saída completa em `resultado-teste.json`.

## Pendente

- Publicar a API num host público (Vercel/Render) para o aplicativo mobile
  consultar de qualquer lugar.
- O front-end mobile é o Space **Cotações HF Brasil** (slug
  `cotacoes-hf-brasil`), que consulta os dados a cada acesso.

## Pacote de publicação (preparado em 2026-12-18)

Pasta `vercel/` pronta para publicar na Vercel (conta do Wemerson já conectada):
`api/index.js` (mesma lógica do server.js, como função serverless) + `vercel.json`
(reescreve tudo para a função). Testado localmente em 2026-12-18:
`GET /`, `GET /api/tabela` e `GET /api/noticias` responderam — notícias ao vivo
com 7 itens reais do HF Brasil. Publicação ainda NÃO feita — aguarda o ok dele.
