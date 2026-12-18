// HF Brasil como API — transforma https://www.hfbrasil.org.br em JSON.
//
// Achado pratico (2026-12-18): o HF Brasil bloqueia requisicao direta de
// servidor via Cloudflare ("Sorry, you have been blocked"). A rota que
// funciona e buscar as paginas pelo proxy do Google Translate
// (www-hfbrasil-org-br.translate.goog), que devolve o HTML completo da
// pagina inicial e dos artigos. As paginas /br/estatistica/* e o banco de
// dados de precos caem no desafio do Cloudflare ate por essa rota.
//
// Inspirado no repositorio API Anything (goodnight000/api-anything):
// aprender como o site entrega os dados e expor isso como uma API JSON.
//
// Endpoints:
//   GET /                        -> documentacao curta
//   GET /api/cotacoes            -> ultima noticia + cotacoes extraidas, por cultura
//   GET /api/cotacoes/:cultura   -> idem, so uma cultura (ex.: banana)
//   GET /api/noticias            -> ultimas noticias da pagina inicial
//   GET /api/tabela              -> ultima tabela de precos conhecida (datada)
// Sem dependencias: so Node >= 18 (fetch nativo).

const http = require('http');

const PORT = process.env.PORT || 8787;
const ORIGEM = 'https://www.hfbrasil.org.br';
const PROXY = 'https://www-hfbrasil-org-br.translate.goog';
const UA = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36';

// Slugs em ingles da inicial /en mapeados para a cultura em portugues.
const SLUG_EN = {
  carrot: 'cenoura', mango: 'manga', tomato: 'tomate', potato: 'batata',
  onion: 'cebola', apple: 'maca', papaya: 'mamao', watermelon: 'melancia',
  melon: 'melao', grape: 'uva', lettuce: 'folhosas',
};

const CULTURAS = {
  banana: 'Banana', batata: 'Batata', cebola: 'Cebola', cenoura: 'Cenoura',
  citros: 'Citros', folhosas: 'Folhosas', maca: 'Maçã', mamao: 'Mamão',
  manga: 'Manga', melancia: 'Melancia', melao: 'Melão', tomate: 'Tomate',
  uva: 'Uva',
};

// Ultima tabela do widget "Precos" do HF/Cepea vista no indice do site
// (referencia 11/12 a 17/12/2026). Usada como referencia datada, nunca
// apresentada como dado ao vivo.
const TABELA_REFERENCIA = {
  fonte: 'HF Brasil/Cepea — widget de preços (última leitura: 17/12/2026)',
  itens: [
    { cultura: 'Banana nanica', data: '11/12/2026', preco: 60.00 },
    { cultura: 'Tomate salada AA', data: '17/12/2026', preco: 110.00 },
    { cultura: 'Batata ágata', data: '17/12/2026', preco: 116.88 },
    { cultura: 'Cebola precoce', data: '11/12/2026', preco: 143.75 },
    { cultura: 'Maçã gala graúda', data: '11/12/2026', preco: 129.48 },
    { cultura: 'Mamão formosa', data: '11/12/2026', preco: 60.49 },
    { cultura: 'Melão amarelo', data: '11/12/2026', preco: 50.67 },
    { cultura: 'Melancia graúda', data: '11/12/2026', preco: 2.69 },
    { cultura: 'Uva itália', data: '11/12/2026', preco: 10.23 },
    { cultura: 'Alface crespa', data: '11/12/2026', preco: 30.85 },
  ],
};

const cache = new Map();
const TTL = 15 * 60 * 1000;

async function buscarPagina(caminho) {
  const hit = cache.get(caminho);
  if (hit && Date.now() - hit.quando < TTL) return hit.html;
  const url = `${PROXY}${caminho}?_x_tr_sl=pt&_x_tr_tl=en&_x_tr_hl=en`;
  const resp = await fetch(url, { headers: { 'User-Agent': UA } });
  const html = await resp.text();
  if (!resp.ok || html.includes('Just a moment') || html.includes('have been blocked')) {
    throw new Error(`HF Brasil nao respondeu por essa rota (status ${resp.status})`);
  }
  cache.set(caminho, { quando: Date.now(), html });
  return html;
}

function texto(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/\s+/g, ' ')
    .trim();
}

function decodificar(s) {
  return s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

// Extrai as noticias da pagina inicial: cultura, data, titulo, resumo e link.
// Aceita /br e /en (a inicial em ingles lista mais culturas); o caminho
// devolvido e sempre o do artigo em portugues (/br/...).
function extrairNoticias(html) {
  const noticias = [];
  const vistos = new Set();
  const re = /href="(https:\/\/www-hfbrasil-org-br\.translate\.goog\/(?:br|en)\/([a-z]+)-cepea-[^"]+?\.aspx)[^"]*"[^>]*>([\s\S]*?)<\/a>/gi;
  let m;
  while ((m = re.exec(html)) !== null) {
    const slugBruto = m[2].toLowerCase();
    const slug = SLUG_EN[slugBruto] || slugBruto;
    const rotulo = texto(decodificar(m[3]));
    if (!rotulo || vistos.has(m[1])) continue;
    vistos.add(m[1]);
    const dm = rotulo.match(/(Janeiro|Fevereiro|Março|Abril|Maio|Junho|Julho|Agosto|Setembro|Outubro|Novembro|Dezembro|January|February|March|April|May|June|July|August|September|October|November|December)\s+\d{1,2},\s+\d{4}/i);
    const tituloM = rotulo.match(/[A-ZÇÃÕ ]+\/CEPEA:\s*(.+)/);
    if (!tituloM) continue;
    const caminhoOriginal = m[1]
      .replace('https://www-hfbrasil-org-br.translate.goog', '')
      .split('?')[0];
    noticias.push({
      cultura: CULTURAS[slug] || slug,
      cultura_slug: slug,
      data: dm ? dm[0] : null,
      titulo: tituloM[1].replace(/\s*leia mais\s*$/i, '').trim(),
      link: ORIGEM + caminhoOriginal,
      caminho: caminhoOriginal,
    });
  }
  return noticias;
}

// Extrai do texto de um artigo os valores em R$ e variacoes percentuais.
function extrairCotacoes(textoArtigo) {
  const valores = [];
  const re = /(R\$|US\$)\s*([\d.]+,\d{2})\s*(\/kg|por kg)?/g;
  let m;
  while ((m = re.exec(textoArtigo)) !== null) {
    const inicio = Math.max(0, m.index - 160);
    valores.push({
      moeda: m[1],
      valor: parseFloat(m[2].replace(/\./g, '').replace(',', '.')),
      unidade: m[3] ? 'kg' : null,
      contexto: textoArtigo.slice(inicio, m.index + m[0].length + 120),
    });
  }
  const variacoes = [];
  const reVar = /(aumento|queda|alta|recuo|redução|reducao)\s+de\s+(\d+(?:,\d+)?)\s*%/gi;
  while ((m = reVar.exec(textoArtigo)) !== null) {
    variacoes.push({ tipo: m[1].toLowerCase(), percentual: parseFloat(m[2].replace(',', '.')) });
  }
  return { valores, variacoes };
}

async function noticiasDaInicial() {
  const todas = [];
  const vistos = new Set();
  for (const caminho of ['/br', '/en']) {
    try {
      for (const n of extrairNoticias(await buscarPagina(caminho))) {
        if (vistos.has(n.caminho)) continue;
        vistos.add(n.caminho);
        todas.push(n);
      }
    } catch (e) { /* a outra lingua ainda pode responder */ }
  }
  return todas;
}

async function cotacoesDaCultura(noticia) {
  const html = await buscarPagina(noticia.caminho);
  const corpo = texto(html);
  const { valores, variacoes } = extrairCotacoes(corpo);
  const resultado = {
    cultura: noticia.cultura,
    cultura_slug: noticia.cultura_slug,
    data_noticia: noticia.data,
    titulo: noticia.titulo,
    link: noticia.link,
    fonte: 'HF Brasil/Cepea',
    cotacoes: valores,
    variacoes,
  };
  // Artigo sem preco em R$/US$ no texto (ex.: materia de exportacao):
  // nao devolve cotacoes vazias sem explicacao — anexa a referencia
  // datada da tabela HF/Cepea da mesma cultura, marcada como referencia.
  if (!valores.length) {
    const nome = noticia.cultura.toLowerCase();
    const ref = TABELA_REFERENCIA.itens.filter((i) => i.cultura.toLowerCase().startsWith(nome));
    if (ref.length) {
      resultado.referencia_tabela = ref;
      resultado.aviso = 'Artigo mais recente sem preco no texto; valores abaixo sao a ultima referencia datada da tabela HF/Cepea, nao cotacao ao vivo.';
    } else {
      resultado.aviso = 'Artigo mais recente sem preco no texto e sem referencia dessa cultura na tabela HF/Cepea.';
    }
  }
  return resultado;
}

function json(res, status, obj) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Access-Control-Allow-Origin': '*' });
  res.end(JSON.stringify(obj, null, 2));
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${PORT}`);
  try {
    if (url.pathname === '/') {
      res.writeHead(200, { 'Content-Type': 'text/plain; charset=utf-8' });
      return res.end('HF Brasil como API\n\nGET /api/cotacoes\nGET /api/cotacoes/:cultura\nGET /api/noticias\nGET /api/tabela\n\nFonte: https://www.hfbrasil.org.br (Hortifruti Brasil/Cepea)\n');
    }
    if (url.pathname === '/api/tabela') {
      return json(res, 200, { atualizado_em: new Date().toISOString(), ...TABELA_REFERENCIA });
    }
    if (url.pathname === '/api/noticias') {
      const noticias = await noticiasDaInicial();
      return json(res, 200, { atualizado_em: new Date().toISOString(), fonte: ORIGEM, total: noticias.length, noticias });
    }
    if (url.pathname === '/api/cotacoes' || url.pathname.startsWith('/api/cotacoes/')) {
      const slugPedida = url.pathname.split('/')[3];
      const noticias = await noticiasDaInicial();
      const porCultura = new Map();
      for (const n of noticias) if (!porCultura.has(n.cultura_slug)) porCultura.set(n.cultura_slug, n);
      let alvo = [...porCultura.values()];
      if (slugPedida) {
        alvo = alvo.filter((n) => n.cultura_slug === slugPedida.toLowerCase());
        if (!alvo.length) return json(res, 404, { erro: `Sem notícia recente de "${slugPedida}" na página inicial do HF Brasil.` });
      }
      const resultado = [];
      for (const n of alvo) {
        try { resultado.push(await cotacoesDaCultura(n)); }
        catch (e) { resultado.push({ cultura: n.cultura, erro: e.message, link: n.link }); }
      }
      return json(res, 200, { atualizado_em: new Date().toISOString(), fonte: ORIGEM, total: resultado.length, cotacoes: resultado });
    }
    return json(res, 404, { erro: 'Rota não encontrada.' });
  } catch (e) {
    return json(res, 502, { erro: e.message });
  }
});

if (require.main === module) {
  servidor.listen(PORT, () => console.log(`HF API rodando em http://localhost:${PORT}`));
}
// Vercel: exporta o handler (req,res) — o servidor http acima usa a mesma logica
module.exports = async (req, res) => {
  // reutiliza o servidor emitindo a requisicao nele
  servidor.emit('request', req, res);
};
