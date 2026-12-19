// node --test app/estoque/sync.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const S = require('./sync.js');

const OWNER = 'owner-1';

// Supabase falso em memória: só o que o sync.js usa
function fakeSb(opts = {}) {
  const T = {}; // tabela -> linhas
  let idSeq = 1;
  const tab = n => (T[n] = T[n] || []);
  const log = [];
  const sb = {
    T, log,
    failOn: null, // (op) => Error|null
    from(name) {
      const q = { name, filters: [], mode: 'select', rows: null, ord: null, rng: null, single: false };
      const run = () => {
        if (sb.failOn) { const e = sb.failOn({ table: name, mode: q.mode, rows: q.rows }); if (e) return { data: null, error: e }; }
        const rows = tab(name);
        const match = r => q.filters.every(f => (f.in ? f.in.includes(r[f.col]) : r[f.col] === f.val));
        if (q.mode === 'select') {
          let out = rows.filter(match).map(r => JSON.parse(JSON.stringify(r)));
          if (q.ord) out.sort((a, b) => (a[q.ord] < b[q.ord] ? -1 : a[q.ord] > b[q.ord] ? 1 : 0));
          if (q.rng) out = out.slice(q.rng[0], q.rng[1] + 1);
          if (q.single) return { data: out[0] || null, error: null };
          return { data: out, error: null };
        }
        if (q.mode === 'upsert') {
          for (const r0 of q.rows) {
            const r = JSON.parse(JSON.stringify(r0));
            const key = q.onConflict || 'id';
            const i = rows.findIndex(x => x[key] === r[key]);
            if (i >= 0) rows[i] = Object.assign(rows[i], r); else rows.push(r);
          }
          log.push(['upsert', name, q.rows.length]);
          return { data: null, error: null };
        }
        if (q.mode === 'insert') {
          for (const r0 of q.rows) { const r = JSON.parse(JSON.stringify(r0)); if (name === 'venda_itens') r.id = idSeq++; rows.push(r); }
          log.push(['insert', name, q.rows.length]);
          return { data: null, error: null };
        }
        if (q.mode === 'delete') {
          const keep = rows.filter(r => !match(r));
          const gone = rows.length - keep.length;
          rows.length = 0; rows.push(...keep);
          // cascata dos filhos
          if (name === 'vendas') T.venda_itens = (T.venda_itens || []).filter(i => keep.some(v => v.id === i.venda_id));
          if (name === 'encomendas') T.encomenda_itens = (T.encomenda_itens || []).filter(i => keep.some(v => v.id === i.encomenda_id));
          log.push(['delete', name, gone]);
          return { data: null, error: null };
        }
      };
      const api = {
        select() { return api; },
        eq(col, val) { q.filters.push({ col, val }); return api; },
        in(col, arr) { q.filters.push({ col, in: arr }); return api; },
        order(col) { q.ord = col; return api; },
        range(a, b) { q.rng = [a, b]; return api; },
        maybeSingle() { q.single = true; return Promise.resolve(run()); },
        upsert(rows, o) { q.mode = 'upsert'; q.rows = [].concat(rows); q.onConflict = o && o.onConflict; return Promise.resolve(run()); },
        insert(rows) { q.mode = 'insert'; q.rows = rows; return Promise.resolve(run()); },
        delete() { q.mode = 'delete'; return api; },
        then(res, rej) { return Promise.resolve(run()).then(res, rej); },
      };
      return api;
    },
    async rpc(fn, args) {
      if (fn !== 'ajusta_estoque') return { error: new Error('rpc?') };
      const p = tab('produtos').find(x => x.id === args.p_id);
      if (!p) return { data: null, error: null };
      p.estoque += args.p_delta;
      log.push(['rpc', fn, args.p_delta]);
      return { data: p.estoque, error: null };
    },
  };
  return sb;
}

const seed = () => ({
  produtos: [
    { id: 1, ml: '50', foto: '/x.webp', nome: 'Savageon', topo: 'Bergamota', custo: 30.3133, frase: 'f', fundo: 'a', marca: 'm', preco: 75, genero: 'masculino', minimo: 2, coracao: 'c', estilos: ['fresco'], estoque: 5, fotoPath: '', ocasioes: ['dia'], publico: false },
    { id: 2, ml: '50', nome: 'Outro', custo: 20, preco: 60, genero: 'feminino', minimo: 1, estilos: [], estoque: 3, ocasioes: [] },
  ],
  clientes: [{ id: 28, nome: 'Felipe', tel: '', obs: '', hist: { total: 65, ultima: '2025-05-02', compras: 1 } }],
  vendas: [], movs: [], pagamentos: [], encomendas: [], fornecedores: [], compras: [], log: [],
  config: { pix: 'a@b.c', catalogo: { ativo: true } },
});

async function bootDb(sb, db) {
  // carrega o banco falso com `db` usando o próprio push (base vazia -> tudo novo)
  const base = { config: {} };
  await S.push(sb, base, db, OWNER, { permiteLote: true });
  return base;
}

test('ida e volta de uma linha não perde campos (extra preservado)', () => {
  const v = { id: 253, data: '2026-12-12', fiado: true, itens: [], lucro: 44.69, pagto: 'Fiado', total: 75, cliente: 'H', desconto: 0, frete: 7, parcelas: [{ venc: '2027-01-07', valor: 75 }] };
  const ent = S.BY_KEY.vendas;
  const r = S.toRow(ent, v, OWNER);
  assert.equal(r.extra.frete, 7);
  const back = S.fromRow(ent, r);
  assert.equal(back.frete, 7);
  assert.equal(back.total, 75);
  assert.deepEqual(back.parcelas, v.parcelas);
});

test('mov de ajuste guarda antes/depois no extra', () => {
  const m = { id: 9, pid: 1, qtd: 2, data: '2026-12-01', tipo: 'ajuste', motivo: 'conferência', antes: 4, depois: 6 };
  const back = S.fromRow(S.BY_KEY.movs, S.toRow(S.BY_KEY.movs, m, OWNER));
  assert.equal(back.antes, 4); assert.equal(back.depois, 6); assert.equal(back.tipo, 'ajuste');
});

test('primeira carga + recarga devolve o mesmo db', async () => {
  const sb = fakeSb(), db = seed();
  await bootDb(sb, db);
  const out = await S.loadAll(sb, OWNER);
  assert.equal(out.produtos.length, 2);
  assert.equal(out.produtos[0].custo, 30.3133);        // sem arredondar
  assert.equal(out.produtos[0].publico, false);        // campo extra
  assert.deepEqual(out.produtos[0].estilos, ['fresco']);
  assert.deepEqual(out.clientes[0].hist, { total: 65, ultima: '2025-05-02', compras: 1 });
  assert.equal(out.config.pix, 'a@b.c');
});

test('venda grava só as linhas mexidas e o estoque como diferença', async () => {
  const sb = fakeSb(), db = seed();
  const base = await bootDb(sb, db);
  sb.log.length = 0;
  db.vendas.push({ id: 500, data: '2026-12-19', cliente: 'Ana', pagto: 'Pix', fiado: false, desconto: 0, total: 75, lucro: 44, itens: [{ pid: 1, qtd: 2, nome: 'Savageon', custo: 30, preco: 75 }] });
  db.produtos[0].estoque -= 2;
  db.movs.push({ id: 501, pid: 1, qtd: 2, data: '2026-12-19', tipo: 'saida', motivo: 'venda' });
  const r = await S.push(sb, base, db, OWNER);
  assert.ok(r.feito >= 4);
  assert.equal(sb.T.produtos.find(p => p.id === 1).estoque, 3);
  assert.equal(sb.T.produtos.find(p => p.id === 2).estoque, 3);                // outro produto intacto
  assert.equal(sb.T.venda_itens.filter(i => i.venda_id === 500).length, 1);
  assert.ok(!sb.log.some(l => l[0] === 'upsert' && l[1] === 'clientes'), 'não regravou clientes');
  // nada pendente depois
  assert.equal(S.diff(base, db, OWNER).length, 0);
});

test('dois aparelhos vendendo ao mesmo tempo: o estoque soma as duas baixas', async () => {
  const sb = fakeSb(), dbA = seed();
  const baseA = await bootDb(sb, dbA);
  const dbB = await S.loadAll(sb, OWNER), baseB = S.clone(dbB);
  dbA.produtos[0].estoque -= 1;   // A vende 1
  dbB.produtos[0].estoque -= 2;   // B vende 2, sem ter visto a venda de A
  await S.push(sb, baseA, dbA, OWNER);
  await S.push(sb, baseB, dbB, OWNER);
  assert.equal(sb.T.produtos.find(p => p.id === 1).estoque, 2);   // 5 - 1 - 2
});

test('dois aparelhos editando linhas diferentes não se sobrescrevem', async () => {
  const sb = fakeSb(), dbA = seed();
  const baseA = await bootDb(sb, dbA);
  const dbB = await S.loadAll(sb, OWNER), baseB = S.clone(dbB);
  dbA.produtos[0].preco = 99;
  dbB.produtos[1].preco = 66;
  dbB.clientes.push({ id: 77, nome: 'Novo', tel: '1', obs: '', hist: {} });
  await S.push(sb, baseA, dbA, OWNER);
  await S.push(sb, baseB, dbB, OWNER);
  const out = await S.loadAll(sb, OWNER);
  assert.equal(out.produtos.find(p => p.id === 1).preco, 99);
  assert.equal(out.produtos.find(p => p.id === 2).preco, 66);
  assert.equal(out.clientes.length, 2);
});

test('queda no meio da venda: a nova tentativa completa sem duplicar itens', async () => {
  const sb = fakeSb(), db = seed();
  const base = await bootDb(sb, db);
  db.vendas.push({ id: 600, data: '2026-12-19', cliente: 'Z', pagto: 'Pix', fiado: false, desconto: 0, total: 150, lucro: 80, itens: [{ pid: 1, qtd: 1, nome: 'a', custo: 30, preco: 75 }, { pid: 2, qtd: 1, nome: 'b', custo: 20, preco: 75 }] });
  let falhou = false;
  sb.failOn = ({ table, mode }) => (table === 'venda_itens' && mode === 'insert' && !falhou ? ((falhou = true), new Error('rede')) : null);
  await assert.rejects(() => S.push(sb, base, db, OWNER), /rede/);
  assert.equal(sb.T.vendas.length, 1);                       // a venda chegou
  assert.equal((sb.T.venda_itens || []).length, 0);           // os itens não
  assert.ok(S.diff(base, db, OWNER).length > 0, 'ainda pendente');
  await S.push(sb, base, db, OWNER);                          // tenta de novo
  assert.equal(sb.T.venda_itens.length, 2);
  assert.equal(S.diff(base, db, OWNER).length, 0);
  await S.push(sb, base, db, OWNER);                          // e de novo: nada muda
  assert.equal(sb.T.venda_itens.length, 2);
});

test('estorno apaga a venda e os itens', async () => {
  const sb = fakeSb(), db = seed();
  db.vendas.push({ id: 700, data: '2026-12-19', cliente: 'Q', pagto: 'Pix', fiado: false, desconto: 0, total: 75, lucro: 40, itens: [{ pid: 1, qtd: 1, nome: 'a', custo: 30, preco: 75 }] });
  const base = await bootDb(sb, db);
  db.vendas = []; db.produtos[0].estoque += 1;
  await S.push(sb, base, db, OWNER);
  assert.equal(sb.T.vendas.length, 0);
  assert.equal(sb.T.venda_itens.length, 0);
  assert.equal(sb.T.produtos.find(p => p.id === 1).estoque, 6);
});

test('encomenda: item marcado e item removido', async () => {
  const sb = fakeSb(), db = seed();
  db.encomendas.push({ id: 800, cliente: 'Lu', data: '2026-12-12', obs: '', status: 'pendente', itens: [{ id: 1, pid: 5, item: '', qtd: 1, ok: false }, { id: 2, pid: 20, item: '', qtd: 1, ok: false }] });
  const base = await bootDb(sb, db);
  db.encomendas[0].itens[0].ok = true;
  db.encomendas[0].itens.splice(1, 1);
  await S.push(sb, base, db, OWNER);
  assert.equal(sb.T.encomenda_itens.length, 1);
  assert.equal(sb.T.encomenda_itens[0].ok, true);
});

test('trava de exclusão em lote (bug não apaga o banco inteiro)', async () => {
  const sb = fakeSb(), db = seed();
  for (let i = 0; i < 40; i++) db.clientes.push({ id: 1000 + i, nome: 'c' + i, tel: '', obs: '', hist: {} });
  const base = await bootDb(sb, db);
  db.clientes = [];
  await assert.rejects(() => S.push(sb, base, db, OWNER), e => e.lote === 41);
  assert.equal(sb.T.clientes.length, 41);
  await S.push(sb, base, db, OWNER, { permiteLote: true });   // restauração de backup liberada
  assert.equal(sb.T.clientes.length, 0);
});

test('config só grava quando muda', async () => {
  const sb = fakeSb(), db = seed();
  const base = await bootDb(sb, db);
  sb.log.length = 0;
  await S.push(sb, base, db, OWNER);
  assert.equal(sb.log.length, 0);
  db.config.meta = { fat: 1000 };
  await S.push(sb, base, db, OWNER);
  assert.deepEqual(sb.T.app_config[0].config.meta, { fat: 1000 });
});

test('pagina quando passa de 1000 linhas', async () => {
  const sb = fakeSb(), db = seed();
  for (let i = 0; i < 1500; i++) db.clientes.push({ id: 5000 + i, nome: 'c' + i, tel: '', obs: '', hist: {} });
  await bootDb(sb, db);
  const out = await S.loadAll(sb, OWNER);
  assert.equal(out.clientes.length, 1501);
});

test('ficha técnica: ingredientes e embalagem ficam no jsonb e voltam iguais', async () => {
  const sb = fakeSb(), db = seed();
  db.fichas = [{ id: 900, pid: 1, tipo: 'body_splash', volume: 100, macera: 0, preparo: 'misturar', obs: '', atualizado: '2026-12-19',
    ingredientes: [{ id: 1, cat: 'essencia', nome: 'Essência X', qtd: 10, compraQtd: 100, compraPreco: 90 }, { id: 2, cat: 'agua', nome: 'Água', qtd: 85, compraQtd: 0, compraPreco: 0 }],
    embalagem: [{ id: 3, nome: 'Frasco', qtd: 1, custo: 2.5 }] }];
  const base = await bootDb(sb, db);
  const out = await S.loadAll(sb, OWNER);
  assert.deepEqual(out.fichas[0].ingredientes, db.fichas[0].ingredientes);
  assert.equal(out.fichas[0].tipo, 'body_splash');
  // mudar um ingrediente grava só a ficha
  sb.log.length = 0;
  db.fichas[0].ingredientes[0].qtd = 12;
  await S.push(sb, base, db, OWNER);
  assert.deepEqual(sb.log.map(l => l[1]), ['fichas_tecnicas']);
  assert.equal(sb.T.fichas_tecnicas[0].ingredientes[0].qtd, 12);
  db.fichas = [];
  await S.push(sb, base, db, OWNER);
  assert.equal(sb.T.fichas_tecnicas.length, 0);
});
