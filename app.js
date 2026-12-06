/* =====================================================================
 * Widget Grist – administration des structures (HTML/CSS/JS pur)
 * Prérequis : widget Custom lié à la table Structures, accès "Full".
 * ===================================================================== */

/** Configuration : adapter les noms de tables / listes si besoin. */
const CONFIG = {
  TABLE: 'Structures', TAGS: 'Tags', ETAPES: 'Etapes',
  TYPES: ['Association', 'Ville', "Établissement d'enseignement", 'Club', 'Autre'],
  DEPTS: ['Aisne', 'Nord', 'Oise', 'Pas-de-Calais', 'Somme'],
  GEO_URL: 'https://api-adresse.data.gouv.fr/search/',
  MAP_CENTER: [50.3, 2.8], MAP_ZOOM: 8,
};

/** État de l'application. */
const S = { rows: [], tags: [], etapes: [], sel: null, map: null, layer: null };

/* ----------------------------- Utilitaires ----------------------------- */

/** Raccourci getElementById. @param {string} id @returns {HTMLElement} */
const $ = (id) => document.getElementById(id);

/** Échappe le HTML. @param {*} s @returns {string} */
const esc = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

/** Extrait les ids d'une RefList Grist (['L', 1, 2] -> [1, 2]). @param {Array|null} v @returns {number[]} */
const ids = (v) => (Array.isArray(v) ? v.slice(1) : []);

/** Convertit une table Grist en colonnes vers un tableau de lignes. @param {Object} t @returns {Object[]} */
const toRows = (t) => t.id.map((id, i) => Object.fromEntries(Object.keys(t).map((k) => [k, t[k][i]])));

/** Retire les accents et met en minuscules (recherche tolérante). @param {string} s @returns {string} */
const norm = (s) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

/* ------------------------------ Données -------------------------------- */

/** Recharge Structures, Tags et Etapes depuis Grist puis réaffiche tout. */
async function load() {
  const [s, t, e] = await Promise.all(
    [CONFIG.TABLE, CONFIG.TAGS, CONFIG.ETAPES].map((n) => grist.docApi.fetchTable(n)));
  S.rows = toRows(s); S.tags = toRows(t); S.etapes = toRows(e).sort((a, b) => (a.Ordre || 0) - (b.Ordre || 0));
  fillFilters(); render();
}

/**
 * Géocode une adresse via l'API Adresse (data.gouv.fr).
 * @param {{Adresse:string, Code_postal:string, Ville:string}} r
 * @returns {Promise<{Latitude:number, Longitude:number}|null>} null si introuvable
 */
async function geocode(r) {
  const q = [r.Adresse, r.Code_postal, r.Ville].filter(Boolean).join(' ');
  if (!q) return null;
  try {
    const res = await fetch(`${CONFIG.GEO_URL}?q=${encodeURIComponent(q)}&limit=1`);
    const f = (await res.json()).features?.[0];
    return f ? { Longitude: f.geometry.coordinates[0], Latitude: f.geometry.coordinates[1] } : null;
  } catch { return null; }
}

/**
 * Enregistre (création ou mise à jour) ; géocode si l'adresse a changé.
 * @param {number|null} id id de la ligne, null pour une création
 * @param {Object} vals valeurs du formulaire
 */
async function save(id, vals) {
  const old = S.rows.find((r) => r.id === id) || {};
  const moved = ['Adresse', 'Code_postal', 'Ville'].some((k) => (old[k] || '') !== vals[k]);
  if (moved || !old.Latitude) {
    const geo = await geocode(vals);
    Object.assign(vals, geo || { Latitude: null, Longitude: null });
    $('msg').textContent = geo ? '' : 'Adresse introuvable : pas de point sur la carte.';
  }
  const action = id ? ['UpdateRecord', CONFIG.TABLE, id, vals] : ['AddRecord', CONFIG.TABLE, null, vals];
  await grist.docApi.applyUserActions([action]);
  await load();
}

/* ------------------------------- Filtres ------------------------------- */

/** Remplit les listes de filtres (conserve la sélection courante). */
function fillFilters() {
  const opts = (id, label, items) => {
    const el = $(id), cur = el.value;
    el.innerHTML = `<option value="">${label}</option>` + items.map(([v, t]) => `<option value="${esc(v)}">${esc(t)}</option>`).join('');
    el.value = cur;
  };
  opts('f-type', 'Tous les types', CONFIG.TYPES.map((x) => [x, x]));
  opts('f-dept', 'Tous les départements', CONFIG.DEPTS.map((x) => [x, x]));
  opts('f-tag', 'Tous les tags', S.tags.map((t) => [t.id, `${t.Label} (${t.Type})`]));
  opts('f-etape', 'Toutes les étapes', S.etapes.map((e) => [e.id, e.Nom]));
}

/** Applique les filtres. @returns {Object[]} structures filtrées */
function filtered() {
  const q = norm($('f-q').value), type = $('f-type').value, dept = $('f-dept').value;
  const tag = +$('f-tag').value, etape = +$('f-etape').value, prop = $('f-prop').value;
  return S.rows.filter((r) =>
    (!q || norm([r.Nom, r.Ville, r.Email, r.Adresse].join(' ')).includes(q)) &&
    (!type || r.Type === type) && (!dept || r.Departement === dept) &&
    (!tag || ids(r.Tags).includes(tag)) && (!etape || ids(r.Etapes).includes(etape)) &&
    (!prop || (prop === '1') === !!r.Proposition));
}

/* ------------------------------ Affichage ------------------------------ */

/** Réaffiche la liste et la carte selon les filtres. */
function render() {
  const rows = filtered();
  $('count').textContent = `${rows.length} structure(s) sur ${S.rows.length}`;
  $('list').innerHTML = rows.map((r) => `
    <li data-id="${r.id}" class="${r.id === S.sel ? 'on' : ''}">
      <strong>${esc(r.Nom) || '(sans nom)'}</strong> ${r.Proposition ? '<span class="badge">à valider</span>' : ''}
      <small>${esc(r.Type)} · ${esc(r.Ville)} ${esc(r.Departement)}</small></li>`).join('');
  renderMap(rows);
}

/** Dessine un marqueur par structure géolocalisée. @param {Object[]} rows */
function renderMap(rows) {
  if (!S.map) {
    S.map = L.map('map').setView(CONFIG.MAP_CENTER, CONFIG.MAP_ZOOM);
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { attribution: '© OpenStreetMap' }).addTo(S.map);
  }
  if (S.layer) S.layer.remove();
  S.layer = L.layerGroup().addTo(S.map);
  const pts = rows.filter((r) => r.Latitude && r.Longitude);
  pts.forEach((r) => L.marker([r.Latitude, r.Longitude]).addTo(S.layer)
    .bindTooltip(r.Nom || '').on('click', () => openForm(r.id)));
  if (pts.length) S.map.fitBounds(pts.map((r) => [r.Latitude, r.Longitude]), { maxZoom: 13, padding: [40, 40] });
}

/** Génère un <select> (simple ou multiple). @returns {string} HTML */
const select = (name, items, selected, multiple = false) =>
  `<select name="${name}" ${multiple ? 'multiple' : ''}>${multiple ? '' : '<option value=""></option>'}` +
  items.map(([v, t]) => `<option value="${esc(v)}" ${[].concat(selected).includes(v) ? 'selected' : ''}>${esc(t)}</option>`).join('') + '</select>';

/**
 * Ouvre le formulaire d'édition.
 * @param {number|null} id id de la structure, null pour une nouvelle
 */
function openForm(id) {
  S.sel = id;
  const r = S.rows.find((x) => x.id === id) || {};
  const txt = (k, label, type = 'text') => `<label>${label}<input name="${k}" type="${type}" value="${esc(r[k])}"></label>`;
  const f = $('form'); f.hidden = false; f.dataset.id = id || '';
  f.innerHTML = `
    <h2>${id ? esc(r.Nom) : 'Nouvelle structure'}</h2>
    ${txt('Nom', 'Nom')}
    <label>Type${select('Type', CONFIG.TYPES.map((x) => [x, x]), r.Type)}</label>
    ${txt('Email', 'Email', 'email')}${txt('Telephone', 'Téléphone', 'tel')}${txt('Site_web', 'Site web', 'url')}
    ${txt('Adresse', 'Adresse')}${txt('Code_postal', 'Code postal')}${txt('Ville', 'Ville')}
    <label>Département${select('Departement', CONFIG.DEPTS.map((x) => [x, x]), r.Departement)}</label>
    <label>Étapes${select('Etapes', S.etapes.map((e) => [e.id, e.Nom]), ids(r.Etapes), true)}</label>
    <label>Tags${select('Tags', S.tags.map((t) => [t.id, `${t.Label} (${t.Type})`]), ids(r.Tags), true)}</label>
    <label class="check"><input name="Proposition" type="checkbox" ${r.Proposition ? 'checked' : ''}> Proposition externe à valider</label>
    <p class="msg" id="msg">${r.Latitude ? `Position : ${r.Latitude.toFixed(4)}, ${r.Longitude.toFixed(4)}` : 'Position calculée à l\'enregistrement.'}</p>
    <div class="actions"><button type="submit">Enregistrer</button><button type="button" class="secondary" id="btn-close">Fermer</button></div>`;
  $('btn-close').onclick = closeForm;
  render();
}

/** Ferme le formulaire. */
function closeForm() { $('form').hidden = true; S.sel = null; render(); }

/** Lit le formulaire et le convertit en valeurs Grist (RefList -> ['L', ...]). @param {HTMLFormElement} f @returns {Object} */
function readForm(f) {
  const d = new FormData(f), v = {};
  ['Nom', 'Type', 'Email', 'Telephone', 'Site_web', 'Adresse', 'Code_postal', 'Ville', 'Departement']
    .forEach((k) => { v[k] = (d.get(k) || '').trim(); });
  v.Proposition = f.elements.Proposition.checked;
  v.Etapes = ['L', ...d.getAll('Etapes').map(Number)];
  v.Tags = ['L', ...d.getAll('Tags').map(Number)];
  return v;
}

/* ------------------------------ Démarrage ------------------------------ */

/** Branche les événements et initialise la connexion à Grist. */
function init() {
  ['f-q', 'f-type', 'f-dept', 'f-tag', 'f-etape', 'f-prop'].forEach((id) => $(id).addEventListener('input', render));
  $('btn-new').onclick = () => openForm(null);
  $('list').onclick = (e) => { const li = e.target.closest('li'); if (li) openForm(+li.dataset.id); };
  $('form').onsubmit = async (e) => { e.preventDefault(); await save(+e.target.dataset.id || null, readForm(e.target)); closeForm(); };
  grist.ready({ requiredAccess: 'full' });
  grist.onRecords(load); // recharge quand les données changent dans Grist
}

init();
