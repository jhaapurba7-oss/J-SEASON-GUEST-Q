// Menu catalogue import/export. Accepts CSV, TSV copied from Excel, and Excel-to-CSV exports.
function parseMenu(text) {
  text = String(text).replace(/^\uFEFF/, '');
  const head = text.split(/\r?\n/).find(l => l.trim()) || '';
  const sep = head.includes('\t') ? '\t' : head.split(';').length > head.split(',').length ? ';' : ',';
  const table = []; let row = [], cell = '', quoted = false, line = 1, start = 1;
  for (let i = 0; i <= text.length; i++) {
    const c = i === text.length ? '\n' : text[i];
    if (quoted && i < text.length) {
      if (c === '"') { if (text[i + 1] === '"') { cell += '"'; i++; } else quoted = false; }
      else { if (c === '\n') line++; cell += c; }
    } else if (c === '"' && !cell.trim()) { quoted = true; cell = ''; }
    else if (c === sep) { row.push(cell.trim()); cell = ''; }
    else if (c === '\n') { row.push(cell.trim()); if (row.some(Boolean)) table.push({ row, line: start }); row = []; cell = ''; start = ++line; }
    else cell += c;
  }
  const errors = quoted ? ['A quotation mark is not closed.'] : [], rows = [], seen = new Set(), codes = new Set();
  const NAMES = {
    category:['category','group','item group','menu group'],
    name:['item','item name','name','menu item','product'],
    price:['price','rate','selling price','sales rate','price (rs)','amount'],
    item_code:['item code','code','sku','plu'],
    uom:['uom','unit','unit of measure'],
    description:['description','details','item description'],
    image_url:['image url','image','photo url','picture url'],
    dietary_tags:['dietary tags','dietary','diet tags','labels'],
    allergens:['allergens','allergy','allergy info'],
    display_order:['display order','sort order','sequence'],
    is_featured:['featured','is featured','recommended'],
    available:['available','availability','in stock'],
    catalogue_status:['catalogue status','status','item status']
  };
  let col = { category:0,name:1,price:2 }, header = false;
  const titles = table.length ? table[0].row.map(x => x.toLowerCase().trim()) : [];
  const found = {};
  for (const k in NAMES) found[k] = titles.findIndex(t => NAMES[k].includes(t));
  if (found.category >= 0 && found.name >= 0 && found.price >= 0) { col = found; header = true; table.shift(); }
  const value = (r,k) => col[k] == null || col[k] < 0 ? '' : String(r[col[k]] ?? '').trim();
  const bool = (v, label, ln) => {
    if (!v) return null;
    if (/^(true|yes|y|1|available|in stock|featured)$/i.test(v)) return true;
    if (/^(false|no|n|0|unavailable|sold out|not featured)$/i.test(v)) return false;
    errors.push(`Line ${ln}: ${label} must be Yes or No.`); return null;
  };
  for (const t of table) {
    const r=t.row, category=value(r,'category'), name=value(r,'name');
    let p=value(r,'price').replace(/^(rs\.?|npr|रू\.?)\s*/i,'');
    if (/^\d{1,3}(,\d{2,3})+(\.\d+)?$/.test(p)) p=p.replace(/,/g,'');
    const price=/^\d{1,6}(\.\d{1,2}0*)?$/.test(p) ? Math.round(Number(p)*100) : 0;
    const key=JSON.stringify([category.toLowerCase(),name.toLowerCase()]);
    const code=value(r,'item_code');
    const image=value(r,'image_url'), description=value(r,'description'), uom=value(r,'uom');
    const dietary=value(r,'dietary_tags').split(/[|;]/).map(x=>x.trim()).filter(Boolean);
    const allergens=value(r,'allergens').split(/[|;]/).map(x=>x.trim()).filter(Boolean);
    const available=bool(value(r,'available'),'Availability',t.line);
    const featured=bool(value(r,'is_featured'),'Featured',t.line);
    const order=value(r,'display_order');
    if (!category || !name) errors.push(`Line ${t.line}: category or item name is empty.`);
    else if (!(price>0)) errors.push(`Line ${t.line}: price is not a valid amount.`);
    else if (seen.has(key)) errors.push(`Line ${t.line}: duplicate item ${name} in ${category}.`);
    else if (code && codes.has(code.toLowerCase())) errors.push(`Line ${t.line}: duplicate item code ${code}.`);
    else if (code.length>40) errors.push(`Line ${t.line}: item code must be 40 characters or fewer.`);
    else if (uom.length>20) errors.push(`Line ${t.line}: serving unit must be 20 characters or fewer.`);
    else if (description.length>500) errors.push(`Line ${t.line}: description must be 500 characters or fewer.`);
    else if (dietary.length>12 || allergens.length>20) errors.push(`Line ${t.line}: too many dietary tags or allergens.`);
    else if (image.length>2048) errors.push(`Line ${t.line}: image URL is too long.`);
    else if (image && !/^https:\/\//i.test(image)) errors.push(`Line ${t.line}: image URL must start with https://.`);
    else if (order && (!/^\d+$/.test(order) || Number(order)>9999)) errors.push(`Line ${t.line}: display order must be a whole number up to 9999.`);
    else {
      seen.add(key); if(code) codes.add(code.toLowerCase());
      rows.push({
        category,name,price,item_code:code,uom:value(r,'uom'),
        description:col.description>=0?description:null,image_url:col.image_url>=0?image:null,
        dietary_tags:col.dietary_tags>=0?dietary:null,
        allergens:col.allergens>=0?allergens:null,
        display_order:order ? Number(order) : null,
        is_featured:featured,available,
        catalogue_status:value(r,'catalogue_status')
      });
    }
  }
  if (!rows.length && !errors.length) errors.push('No menu items found.');
  return { rows, errors, header };
}
function menuCsv(items) {
  const cell = v => { const s=String(v == null ? '' : v); return /[",;\t\r\n]/.test(s) ? '"' + s.replace(/"/g,'""') + '"' : s; };
  const headers=['Item Name','Item Code','Category','Rate','UOM','Description','Image URL','Dietary Tags','Allergens','Display Order','Featured','Available','Catalogue Status','Archived At'];
  const rows=(items||[]).map(i=>[
    i.name,i.item_code,i.category,(Number(i.price||0)/100).toFixed(2),i.uom,i.description,i.image_url,
    (i.dietary_tags||[]).join('|'),(i.allergens||[]).join('|'),i.display_order,
    i.is_featured ? 'Yes':'No',i.available ? 'Yes':'No',
    i.is_listed===false || i.archived_at ? 'Archived':'Active',i.archived_at
  ]);
  return '\uFEFF'+[headers,...rows].map(r=>r.map(cell).join(',')).join('\r\n')+'\r\n';
}
if (typeof module !== 'undefined') module.exports = Object.assign(parseMenu,{menuCsv});
