/* Aura Parfum · sincronização por linhas (tabelas do Supabase)
 *
 * O app continua trabalhando com o objeto `db` em memória (db.produtos, db.vendas...).
 * Este módulo só cuida de: carregar as tabelas para `db` e gravar de volta APENAS as linhas
 * que mudaram (comparando `db` com `base`, a última versão sincronizada).
 * Substitui o JSON único (app_state) e a função mescla().
 */
(function (root) {
  'use strict';

  // tipos de coluna
  //  s texto · n número · i inteiro · b booleano
  //  N número anulável · B booleano anulável · D data anulável · T timestamp anulável
  //  j jsonb (com valor padrão) · a array de texto
  const conv = {
    s: v => (v == null ? '' : String(v)),
    n: v => (isFinite(+v) && v !== '' && v != null ? +v : 0),
    i: v => Math.round(isFinite(+v) && v !== '' && v != null ? +v : 0),
    b: v => !!v,
    N: v => (v == null || v === '' || !isFinite(+v) ? null : +v),
    B: v => (v == null ? null : !!v),
    D: v => (v ? String(v).slice(0, 10) : null),
    T: v => { if (!v) return null; const d = new Date(v); return isNaN(d) ? null : d.toISOString(); },
    a: v => (Array.isArray(v) ? v.map(String) : []),
  };

  // cada entidade: chave em db, tabela, colunas { chaveJS: [colunaDB, tipo] }
  const ENT = [
    { key: 'produtos', table: 'produtos', cols: {
      nome: ['nome', 's'], marca: ['marca', 's'], ml: ['ml', 's'], genero: ['genero', 's'], preco: ['preco', 'n'], custo: ['custo', 'n'],
      estoque: ['estoque', 'i'], minimo: ['minimo', 'i'], foto: ['foto', 's'], fotoPath: ['foto_path', 's'], frase: ['frase', 's'],
      topo: ['topo', 's'], coracao: ['coracao', 's'], fundo: ['fundo', 's'], estilos: ['estilos', 'a'], ocasioes: ['ocasioes', 'a'] },
      stock: true },
    { key: 'clientes', table: 'clientes', cols: {
      nome: ['nome', 's'], tel: ['tel', 's'], endereco: ['endereco', 's'], obs: ['obs', 's'], hist: ['hist', 'j', {}] } },
    { key: 'vendas', table: 'vendas', cols: {
      data: ['data', 'D'], cliente: ['cliente', 's'], pagto: ['pagto', 's'], fiado: ['fiado', 'b'], desconto: ['desconto', 'n'],
      total: ['total', 'n'], lucro: ['lucro', 'n'], parcelas: ['parcelas', 'j', []] },
      child: { key: 'itens', table: 'venda_itens', fk: 'venda_id', hasId: false, cols: {
        pid: ['pid', 'N'], nome: ['nome', 's'], qtd: ['qtd', 'i'], custo: ['custo', 'n'], preco: ['preco', 'n'] } } },
    { key: 'movs', table: 'movimentos_estoque', cols: {
      pid: ['pid', 'N'], qtd: ['qtd', 'i'], data: ['data', 'D'], tipo: ['tipo', 's'], motivo: ['motivo', 's'], obs: ['obs', 's'], custo: ['custo', 'N'] } },
    { key: 'encomendas', table: 'encomendas', cols: {
      cliente: ['cliente', 's'], data: ['data', 'D'], obs: ['obs', 's'], status: ['status', 's'], avisado: ['avisado', 'B'], entregue: ['entregue', 'D'] },
      child: { key: 'itens', table: 'encomenda_itens', fk: 'encomenda_id', hasId: true, cols: {
        pid: ['pid', 'N'], item: ['item', 's'], qtd: ['qtd', 'i'], ok: ['ok', 'b'] } } },
    { key: 'pagamentos', table: 'pagamentos', cols: {
      data: ['data', 'D'], cliente: ['cliente', 's'], valor: ['valor', 'n'], forma: ['forma', 's'] } },
    { key: 'fornecedores', table: 'fornecedores', cols: {
      nome: ['nome', 's'], tipo: ['tipo', 's'], tel: ['tel', 's'], site: ['site', 's'], usuario: ['usuario', 's'], senha: ['senha', 's'], obs: ['obs', 's'] } },
    { key: 'compras', table: 'compras', cols: {
      data: ['data', 'D'], fid: ['fid', 'N'], itens: ['itens', 'j', []], obs: ['obs', 's'], status: ['status', 's'] } },
    { key: 'fichas', table: 'fichas_tecnicas', cols: {
      pid: ['pid', 'N'], tipo: ['tipo', 's'], volume: ['volume', 'n'], macera: ['macera', 'i'], preparo: ['preparo', 's'], obs: ['obs', 's'],
      ingredientes: ['ingredientes', 'j', []], embalagem: ['embalagem', 'j', []], atualizado: ['atualizado', 'D'] } },
    { key: 'lotes', table: 'lotes_fabricacao', cols: {
      lote: ['lote', 's'], pid: ['pid', 'N'], produto: ['produto', 's'], funcao: ['funcao', 's'], qtd: ['qtd', 'i'], ml: ['ml', 'n'],
      fab: ['fab', 'D'], val: ['val', 'D'], ingredientes: ['ingredientes', 's'] } },
    { key: 'log', table: 'app_log', cols: {
      t: ['t', 'T'], u: ['u', 's'], k: ['k', 's'], d: ['d', 's'] } },
  ];
  const BY_KEY = Object.fromEntries(ENT.map(e => [e.key, e]));
  const BY_TABLE = {};
  ENT.forEach(e => { BY_TABLE[e.table] = e; if (e.child) BY_TABLE[e.child.table] = e; });
  BY_TABLE.app_config = { key: 'config' };

  const clone = o => JSON.parse(JSON.stringify(o));
  const J = JSON.stringify;

  function cv(type, v, def) {
    if (type === 'j') return v == null ? clone(def) : v;
    return conv[type](v);
  }

  // objeto do app -> linha da tabela (colunas conhecidas + extra para o resto)
  function toRow(ent, o, owner, opts) {
    opts = opts || {};
    const row = { id: o.id, owner_id: owner };
    const known = new Set(['id']);
    for (const k in ent.cols) {
      known.add(k);
      if (opts.skipStock && k === 'estoque') continue;
      const [col, type, def] = ent.cols[k];
      row[col] = cv(type, o[k], def);
    }
    if (ent.child) known.add(ent.child.key);
    const extra = {};
    for (const k in o) if (!known.has(k) && o[k] !== undefined) extra[k] = o[k];
    row.extra = extra;
    return row;
  }
  function fromRow(ent, r) {
    const o = Object.assign({}, r.extra || {});
    o.id = r.id;
    for (const k in ent.cols) {
      const [col, type] = ent.cols[k];
      const v = r[col];
      if (v === null || v === undefined) {
        if (type === 'N' || type === 'B' || type === 'D' || type === 'T') continue; // chave ausente, como no app original
        continue;
      }
      o[k] = v;
    }
    return o;
  }
  function childRow(c, parentId, it, owner, idx) {
    const row = { [c.fk]: parentId, owner_id: owner };
    if (c.hasId) row.id = it.id;
    const known = new Set(['id']);
    for (const k in c.cols) { known.add(k); const [col, type, def] = c.cols[k]; row[col] = cv(type, it[k], def); }
    const extra = {};
    for (const k in it) if (!known.has(k) && it[k] !== undefined) extra[k] = it[k];
    row.extra = extra;
    return row;
  }
  function childFromRow(c, r) {
    const o = Object.assign({}, r.extra || {});
    if (c.hasId) o.id = r.id;
    for (const k in c.cols) {
      const [col, type] = c.cols[k];
      const v = r[col];
      if (v === null || v === undefined) continue;
      o[k] = v;
    }
    return o;
  }

  // chave estável de uma linha (para comparar sem depender da forma do objeto)
  const rowKey = (ent, o) => J(toRow(ent, o, 0));
  const rowKeyNoStock = (ent, o) => J(toRow(ent, o, 0, { skipStock: true }));
  const childKey = (ent, o) => J((o[ent.child.key] || []).map(it => childRow(ent.child, 0, it, 0)));

  /* ------------------------------------------------------------------ diff */
  // devolve a lista de operações para levar `base` até `db`. Cada operação tem commit(base)
  // que atualiza `base` depois que o servidor confirmou.
  function diff(base, db, owner) {
    const ops = [];
    for (const ent of ENT) {
      const A = db[ent.key] || [], B = base[ent.key] || [];
      const bm = new Map(B.map(x => [x.id, x])), am = new Map(A.map(x => [x.id, x]));
      const novos = [], mudou = [], estoques = [], childOps = [];
      for (const x of A) {
        const b = bm.get(x.id);
        if (!b) {
          novos.push(x);
        } else if (ent.stock) {
          if (rowKeyNoStock(ent, x) !== rowKeyNoStock(ent, b)) mudou.push(x);
          const d = (+x.estoque || 0) - (+b.estoque || 0);
          if (Math.round(d) !== 0) estoques.push({ x, d: Math.round(d) });
        } else if (rowKey(ent, x) !== rowKey(ent, b)) {
          mudou.push(x);
        }
        if (ent.child) {
          if (!b || childKey(ent, x) !== childKey(ent, b)) childOps.push(x);
        }
      }
      const removidos = B.filter(b => !am.has(b.id));

      if (novos.length) {
        const snap = clone(novos);
        // filhos (itens) só entram em `base` quando a operação deles for confirmada
        const semFilhos = snap.map(o => (ent.child ? Object.assign({}, o, { [ent.child.key]: [] }) : o));
        ops.push({ kind: 'upsert', table: ent.table, rows: snap.map(o => toRow(ent, o, owner)),
          commit: bs => { bs[ent.key] = (bs[ent.key] || []).concat(semFilhos); } });
      }
      if (mudou.length) {
        const snap = clone(mudou);
        ops.push({ kind: 'upsert', table: ent.table, rows: snap.map(o => toRow(ent, o, owner, { skipStock: !!ent.stock })),
          commit: bs => {
            const m = new Map(snap.map(o => [o.id, o]));
            bs[ent.key] = (bs[ent.key] || []).map(b => {
              const n = m.get(b.id); if (!n) return b;
              if (ent.stock) return Object.assign({}, n, { estoque: b.estoque }); // estoque entra pela operação própria
              if (ent.child) return Object.assign({}, n, { [ent.child.key]: b[ent.child.key] }); // itens têm operação própria
              return n;
            });
          } });
      }
      for (const { x, d } of estoques) {
        const est = x.estoque;
        ops.push({ kind: 'estoque', id: x.id, delta: d,
          commit: bs => { const b = (bs[ent.key] || []).find(y => y.id === x.id); if (b) b.estoque = est; } });
      }
      for (const x of childOps) {
        const snap = clone(x), c = ent.child;
        const rows = (snap[c.key] || []).map((it, i) => childRow(c, snap.id, it, owner, i));
        ops.push({ kind: 'children', table: c.table, fk: c.fk, parent: snap.id, rows, hasId: c.hasId,
          commit: bs => { const b = (bs[ent.key] || []).find(y => y.id === snap.id); if (b) b[c.key] = snap[c.key]; } });
      }
      if (removidos.length) {
        const ids = removidos.map(r => r.id);
        ops.push({ kind: 'delete', table: ent.table, ids,
          commit: bs => { const s = new Set(ids); bs[ent.key] = (bs[ent.key] || []).filter(b => !s.has(b.id)); } });
      }
    }
    if (J(db.config || {}) !== J(base.config || {})) {
      const cfg = clone(db.config || {});
      ops.push({ kind: 'config', row: { owner_id: owner, config: cfg, atualizado: new Date().toISOString() },
        commit: bs => { bs.config = cfg; } });
    }
    return ops;
  }

  const contaApagados = ops => ops.filter(o => o.kind === 'delete').reduce((s, o) => s + o.ids.length, 0);

  /* ------------------------------------------------------------- executar */
  async function runOp(sb, op) {
    if (op.kind === 'upsert') {
      const { error } = await sb.from(op.table).upsert(op.rows, { onConflict: 'id' });
      if (error) throw error;
    } else if (op.kind === 'estoque') {
      const { error } = await sb.rpc('ajusta_estoque', { p_id: op.id, p_delta: op.delta });
      if (error) throw error;
    } else if (op.kind === 'children') {
      if (op.hasId) {
        // itens com id próprio: grava os atuais e apaga só os que sumiram
        if (op.rows.length) { const { error } = await sb.from(op.table).upsert(op.rows, { onConflict: 'id' }); if (error) throw error; }
        const { data, error: e1 } = await sb.from(op.table).select('id').eq(op.fk, op.parent);
        if (e1) throw e1;
        const keep = new Set(op.rows.map(r => r.id));
        const sobra = (data || []).map(r => r.id).filter(id => !keep.has(id));
        if (sobra.length) { const { error } = await sb.from(op.table).delete().in('id', sobra); if (error) throw error; }
      } else {
        // itens sem id: troca o conjunto inteiro da venda
        const { error: e1 } = await sb.from(op.table).delete().eq(op.fk, op.parent);
        if (e1) throw e1;
        if (op.rows.length) { const { error } = await sb.from(op.table).insert(op.rows); if (error) throw error; }
      }
    } else if (op.kind === 'delete') {
      const { error } = await sb.from(op.table).delete().in('id', op.ids);
      if (error) throw error;
    } else if (op.kind === 'config') {
      const { error } = await sb.from('app_config').upsert(op.row, { onConflict: 'owner_id' });
      if (error) throw error;
    }
  }

  // Grava as diferenças. Retorna { feito, restante }. Se uma operação falhar, para e relança o erro;
  // o que já foi confirmado fica em `base`, o resto é tentado de novo na próxima chamada.
  async function push(sb, base, db, owner, opts) {
    opts = opts || {};
    const snapDb = clone(db);
    const ops = diff(base, snapDb, owner);
    if (!ops.length) return { feito: 0 };
    const n = contaApagados(ops);
    if (n > (opts.maxApagar || 25) && !opts.permiteLote) {
      const e = new Error('lote-de-exclusao'); e.lote = n; throw e;
    }
    // pais antes dos filhos já é a ordem de ENT; exclusões de um tipo vêm depois dos seus upserts
    let feito = 0;
    for (const op of ops) { await runOp(sb, op); op.commit(base); feito++; }
    return { feito };
  }

  /* --------------------------------------------------------------- carregar */
  async function fetchAll(sb, table, owner, order) {
    const out = [], PAGE = 1000;
    for (let from = 0; ; from += PAGE) {
      let q = sb.from(table).select('*').eq('owner_id', owner).order(order || 'id', { ascending: true }).range(from, from + PAGE - 1);
      const { data, error } = await q;
      if (error) throw error;
      out.push(...(data || []));
      if (!data || data.length < PAGE) break;
    }
    return out;
  }

  async function loadEntity(sb, ent, owner) {
    const rows = await fetchAll(sb, ent.table, owner);
    const list = rows.map(r => fromRow(ent, r));
    if (ent.child) {
      const c = ent.child;
      const crow = await fetchAll(sb, c.table, owner);
      const by = new Map();
      crow.forEach(r => { const a = by.get(r[c.fk]) || []; a.push(childFromRow(c, r)); by.set(r[c.fk], a); });
      list.forEach(o => { o[c.key] = by.get(o.id) || []; });
    }
    if (ent.key === 'log') list.sort((a, b) => (a.t < b.t ? -1 : a.t > b.t ? 1 : a.id - b.id));
    return list;
  }

  async function loadConfig(sb, owner) {
    const { data, error } = await sb.from('app_config').select('config').eq('owner_id', owner).maybeSingle();
    if (error) throw error;
    return data ? data.config || {} : {};
  }

  async function loadAll(sb, owner) {
    const parts = await Promise.all(ENT.map(e => loadEntity(sb, e, owner)));
    const config = await loadConfig(sb, owner);
    const db = { config };
    ENT.forEach((e, i) => { db[e.key] = parts[i]; });
    return db;
  }

  const api = { ENT, BY_KEY, BY_TABLE, toRow, fromRow, diff, push, loadAll, loadEntity, loadConfig, runOp, clone, contaApagados };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  else root.Sync = api;
})(typeof window !== 'undefined' ? window : globalThis);
