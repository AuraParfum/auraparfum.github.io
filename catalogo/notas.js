/* Imagens das notas olfativas. Uso: notasImgs("baunilha, âmbar", "caminho/base/") */
(function(){
const A={funcho:['funcho','erva-doce','erva doce'],abacaxi:['abacaxi'],absinto:['absinto'],acafrao:['acafrao'],almiscar:['almiscar','almiscar branco'],ambroxan:['ambroxan'],anis:['anis','anis-estrelado'],baunilha:['baunilha'],mandarina:['mandarina','tangerina'],cacau:['cacau'],cedro:['cedro'],cereja:['cereja'],ambar:['ambar','ambar-gris'],lichia:['lichia'],especiarias:['especiarias','canela','noz-moscada','cardamomo'],tonka:['fava tonka','tonka'],gengibre:['gengibre','flor de gengibre'],'flor-de-laranjeira':['flor de laranjeira'],frutas:['frutas','frutas tropicais'],pimenta:['pimenta','pimenta-rosa','pimenta-de-sichuan'],geranio:['geranio'],hortela:['hortela'],jasmim:['jasmim'],labdanum:['labdanum'],laranja:['laranja','laranja siciliana'],lavanda:['lavanda']};
const M={};for(const f in A)A[f].forEach(n=>M[n]=f);
const k=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim();
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
window.notasImgs=function(txt,base){
  const l=(txt||'').split(',').map(s=>s.trim()).filter(Boolean);if(!l.length)return '';
  return '<div class="nimgs">'+l.map(n=>{const f=M[k(n)];
    return f?`<span class="nimg"><img src="${base}${f}.webp" alt="" loading="lazy"><em>${esc(n)}</em></span>`:`<span class="npill">${esc(n)}</span>`}).join('')+'</div>';
};
window.NOTAS_CSS='.nimgs{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 8px}.nimg{display:flex;flex-direction:column;align-items:center;width:62px;text-align:center}.nimg img{width:52px;height:52px;object-fit:contain;border-radius:50%;background:#fff;border:1px solid #e6dccb;padding:3px;box-sizing:border-box}.npill{align-self:center;font-size:12px;padding:4px 10px;border-radius:20px;background:#faf6ee;border:1px solid #e6dccb;color:#4a4039}.nimg em{font-style:normal;font-size:11px;line-height:1.15;margin-top:3px;color:#4a4039}';
})();
