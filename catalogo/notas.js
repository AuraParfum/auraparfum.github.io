/* Imagens das notas olfativas. Uso: notasImgs("baunilha, âmbar", "caminho/base/") */
(function(){
const F=["abacaxi", "absinto", "acafrao", "almiscar-branco", "ambar", "ambroxan", "amora", "anis", "baunilha", "bergamota", "cacau", "cedro", "cereja", "cumarina", "elemi", "erva-doce", "especiarias", "fava-tonka", "flor-de-gengibre", "flor-de-laranjeira", "frutas-amarelas", "frutas-secas", "geranio", "hortela", "jasmim", "ladano", "laranja", "lavanda", "lichia", "limao-siciliano", "lucia-lima", "maca", "maca-verde", "madeira", "mandarina", "mel", "morango", "musgo-de-carvalho", "notas-herbais", "notas-minerais", "notas-oceanicas", "patchouli", "pera", "pessego", "pimenta-branca", "pimenta-preta", "pimenta-rosa", "rosa", "ruibarbo", "salvia", "talco", "toranja", "tuberosa", "vetiver", "ylang-ylang"];const AL={"funcho": "erva-doce", "tangerina": "mandarina", "ambar-gris": "ambar", "almiscar": "almiscar-branco", "canela": "especiarias", "cardamomo": "especiarias", "noz-moscada": "especiarias", "frutas": "frutas-amarelas", "limao": "limao-siciliano", "madeiras": "madeira", "laranja-siciliana": "laranja", "labdanum": "ladano", "tonka": "fava-tonka", "musgo": "musgo-de-carvalho", "pimenta": "pimenta-preta", "pimenta-de-sichuan": "pimenta-preta", "gengibre": "flor-de-gengibre", "salvia-esclareia": "salvia", "ylang": "ylang-ylang", "groselha": "frutas-secas", "frutas-vermelhas": "frutas-secas"};
const M={};F.forEach(f=>M[f]=f);for(const a in AL)M[a]=AL[a];
const k=s=>s.normalize('NFD').replace(/[̀-ͯ]/g,'').toLowerCase().trim().replace(/[\s_]+/g,'-');
const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
window.notasImgs=function(txt,base){
  const l=(txt||'').split(',').map(s=>s.trim()).filter(Boolean);if(!l.length)return '';
  return '<div class="nimgs">'+l.map(n=>{const f=M[k(n)];
    return f?`<span class="nimg"><img src="${base}${f}.webp" alt="" loading="lazy"><em>${esc(n)}</em></span>`:`<span class="npill">${esc(n)}</span>`}).join('')+'</div>';
};
window.NOTAS_CSS='.nimgs{display:flex;flex-wrap:wrap;gap:8px;margin:4px 0 8px}.nimg{display:flex;flex-direction:column;align-items:center;width:62px;text-align:center}.nimg img{width:52px;height:52px;object-fit:contain;border-radius:50%;background:#fff;border:1px solid #e6dccb;padding:3px;box-sizing:border-box}.npill{align-self:center;font-size:12px;padding:4px 10px;border-radius:20px;background:#faf6ee;border:1px solid #e6dccb;color:#4a4039}.nimg em{font-style:normal;font-size:11px;line-height:1.15;margin-top:3px;color:#4a4039}';
})();
