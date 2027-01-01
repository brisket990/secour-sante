// Formulaires Google courts du SMUR Beaujon : Check-list 2027, bio-nettoyage et
// changement de garde. L'appli remplit ce qu'elle connaît, l'agent complète, puis
// le formulaire s'ouvre pré-rempli dans le navigateur : c'est l'agent qui envoie.
// Les valeurs `opts` sont les libellés exacts des options Google (ou [libellé
// Google, libellé affiché]) ; `id` est l'identifiant entry.* de la question.
// Si un formulaire change : mettre à jour son url, ses id et ses options ici.
(function () {
const AR = ['4048', '4026', '4011'];
const VRIM = ['2502', '2301', '3355', '3354'];
const OTHER = 'Autre';
const fullName = () => (userInfo ? `${userInfo.nom} ${userInfo.prenom}` : '');
const formUrl = id => `https://docs.google.com/forms/d/e/${id}/viewform?usp=pp_url`;
const pad = n => String(n).padStart(2, '0');
const isoDay = d => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

const FORMS = {
  check2027: {
    title: 'Check-list 2027',
    intro: 'Ambulance de réanimation ou VRIM, à chaque prise de service. Il ne restera qu\'à faire Suivant jusqu\'à Envoyer.',
    url: formUrl('1FAIpQLSdOSJiXf-7EwJ14JdU7AJQZh2mGLcAtbY_mn5BNQABowDV-kQ'),
    fixed: [[1682888746, 'SAMU 92'], [1416498598, 'BJN']],
    fields: [
      { k: 'aph', id: 1285747226, label: 'Numéro APH', type: 'text', req: 1, def: () => profileAph },
      { k: 'type', id: 1557534974, label: 'Type de moyen', type: 'chips', req: 1, remember: 1,
        opts: ['AR', 'VRIM', ['AR Relais du site', 'AR relais du site'], ['VRIM Relais du site', 'VRIM relais du site'], ['AR Relais SCA', 'AR relais SCA'], 'VRIM relais SCA'] },
      { k: 'veh', label: 'N° AP du véhicule', type: 'chips', req: 1, remember: 1, show: v => !!v.type,
        opts: v => [...(v.type.startsWith('AR') ? AR : VRIM), OTHER] },
      { k: 'vehOther', label: 'Numéro AP', type: 'text', req: 1, show: v => v.veh === OTHER },
      { k: 'km', id: 1844847711, label: 'Kilométrage', type: 'num', req: 1 },
      { k: 'conf', id: 2123582676, label: 'Le véhicule peut-il être mis en service ?', type: 'chips', req: 1,
        opts: [['CONFORME', 'Oui, conforme'], ['NON CONFORME', 'Non conforme']], alert: 'NON CONFORME',
        hint: v => (v.conf === 'NON CONFORME' ? 'Prévenir votre encadrant ou l\'astreinte.' : '') },
      { k: 'com', id: 1962266073, label: 'Commentaire', type: 'area',
        req: v => v.conf === 'NON CONFORME', empty: 'RAS', help: 'Laissé vide, « RAS » est indiqué.' },
    ],
    extra: v => [[958929681, v.veh === OTHER ? v.vehOther : v.veh]],
    done: 'Ensuite : Suivant jusqu\'à Envoyer.',
  },
  bio: {
    title: 'Bio-nettoyage',
    intro: 'Bio-nettoyage des véhicules du SMUR Beaujon.',
    url: formUrl('1FAIpQLSe9lUHju25sT0AEoguq6Uhg8Ud9vcOkDWNHgaL9enliEz4kLA'),
    fields: [
      { k: 'veh', id: 2133127262, label: 'Véhicule', type: 'chips', req: 1, remember: 1,
        opts: [['VRIM  2502 - Beaujon 01', 'VRIM 2502 · BJN 01'], ['AR 4048 - Beaujon 02', 'AR 4048 · BJN 02'], ['AR 4026- Beaujon 03', 'AR 4026 · BJN 03'], ['AR 4011 - Beaujon 04', 'AR 4011 · BJN 04'], ['Autre véhicule', 'Autre véhicule']] },
      { k: 'vehOther', id: 1203257872, label: 'Numéro AP du véhicule', type: 'text', req: 1, show: v => v.veh === 'Autre véhicule', hidden: '0' },
      { k: 'kind', id: 1968189696, label: 'Type de bio-nettoyage', type: 'chips', req: 1,
        opts: [['Bio-Nettoyage Hebdomadaire', 'Hebdomadaire'], ['Bio-Nettoyage spécifique (BMR, Covid, etc.)', 'Spécifique (BMR, Covid…)']] },
      { k: 'ade', id: 1316606644, label: 'Nom ADE', type: 'text', req: 1, def: fullName },
      { k: 'ide', id: 21973431, label: 'Nom I(a)DE', type: 'text', req: 1 },
      { k: 'med', id: 1191492637, label: 'Nom médecin', unit: 'facultatif', type: 'text' },
      { k: 'real', id: 1441847285, label: 'Réalisation', type: 'chips', req: 1,
        opts: [['Entièrement réalisé', 'Entièrement'], ['Partiellement réalisé (à détailler dans Commentaires)', 'Partiellement'], ['Non réalisé (à détailler dans Commentaires)', 'Non réalisé']] },
      { k: 'com', id: 1796163629, label: 'Commentaires', type: 'area',
        req: v => !!v.real && !v.real.startsWith('Entièrement'), empty: 'RAS',
        help: 'À détailler si le bio-nettoyage est partiel ou non réalisé. Sinon, laissé vide, « RAS » est indiqué.' },
    ],
  },
  garde: {
    title: 'Changement de garde',
    intro: 'Demande à faire au moins 7 jours avant la garde à échanger, dans le respect du temps de travail des deux agents.',
    url: formUrl('1FAIpQLSdaYjs742nej2tGe29PUg_hDm5ztVwHybddySTZ2MInVLrpPQ'),
    fixed: [[30411831, 'SMUR Beaujon']],
    fields: [
      { k: 'from', id: 2021846094, label: 'Ambulancier demandeur', type: 'text', req: 1, def: fullName },
      { k: 'to', id: 1151310125, label: 'Ambulancier qui remplace', type: 'text', req: 1 },
      { k: 'd1', id: 1968979083, label: 'Date de la garde prévue', type: 'date', req: 1 },
      { k: 's1', id: 1074777878, label: 'Garde prévue', type: 'chips', req: 1, opts: ['Jour', 'Nuit'] },
      { k: 'd2', id: 1546524447, label: 'Date de la garde rendue', unit: 'facultatif', type: 'date' },
      { k: 's2', id: 1090917135, label: 'Garde rendue', type: 'chips', req: 1, show: v => !!v.d2, opts: ['Jour', 'Nuit'] },
      // Jamais coché d'avance : c'est une attestation de l'agent
      { k: 'ok', id: 991889484, label: 'Accord du collègue', type: 'check', value: 'Oui je confirme', req: 1,
        text: 'J\'atteste avoir reçu l\'accord préalable de mon ou ma collègue pour cet échange.' },
    ],
    warn(v) {
      if (!v.d1) return '';
      const limit = new Date();
      limit.setDate(limit.getDate() + 7);
      if (v.d1 < isoDay(new Date())) return 'La garde prévue est déjà passée : vérifiez la date.';
      return v.d1 < isoDay(limit) ? 'Garde dans moins de 7 jours : le délai demandé n\'est pas respecté.' : '';
    },
  },
};

let profileAph = '';
const store = {
  get(k) { try { return localStorage.getItem('gf_' + k); } catch { return null; } },
  set(k, v) { try { localStorage.setItem('gf_' + k, v); } catch { /* stockage indisponible */ } },
};
const on = (rule, v) => (typeof rule === 'function' ? rule(v) : !!rule);
const pair = o => (Array.isArray(o) ? o : [o, o]);

function makeForm(key) {
  const F = FORMS[key];
  const root = document.getElementById('view-' + key);
  const el = k => root.querySelector(`[data-f="${k}"]`);
  const fid = k => `gf-${key}-${k}`;

  const chipsHtml = (f, v, selected) => (typeof f.opts === 'function' ? f.opts(v) : f.opts).map(pair).map(([value, text]) =>
    `<label><input type="radio" name="${fid(f.k)}" value="${value}"${value === selected ? ' checked' : ''}><span>${text}</span></label>`).join('');

  function fieldHtml(f) {
    const label = `${f.label}${f.unit ? ` <small>(${f.unit})</small>` : ''}`;
    const help = f.help ? `<small class="form-help">${f.help}</small>` : '';
    let body;
    if (f.type === 'chips') body = `<span class="cl-lbl" id="${fid(f.k)}-l">${label}</span><div class="cl-chips" role="radiogroup" aria-labelledby="${fid(f.k)}-l"></div>`;
    else if (f.type === 'check') body = `<span class="cl-lbl">${label}</span><label class="gf-check"><input type="checkbox" id="${fid(f.k)}"><span>${f.text}</span></label>`;
    else if (f.type === 'area') body = `<label for="${fid(f.k)}">${label}</label><textarea id="${fid(f.k)}"></textarea>`;
    else body = `<label for="${fid(f.k)}">${label}</label><input id="${fid(f.k)}" autocomplete="off" ${f.type === 'num' ? 'type="number" min="0" inputmode="numeric"' : `type="${f.type}"`}>`;
    return `<div class="cl-field" data-f="${f.k}">${body}${help}<div class="cl-hint" hidden></div></div>`;
  }

  function values() {
    const v = {};
    for (const f of F.fields) {
      if (f.type === 'chips') v[f.k] = el(f.k).querySelector('input:checked')?.value || '';
      else if (f.type === 'check') v[f.k] = document.getElementById(fid(f.k)).checked ? f.value : '';
      else v[f.k] = document.getElementById(fid(f.k)).value.trim();
    }
    return v;
  }

  // Les choix de véhicule dépendent du type de moyen : on les refait s'il change
  function refreshOptions() {
    for (const f of F.fields.filter(x => typeof x.opts === 'function')) {
      const v = values();
      const box = el(f.k).querySelector('.cl-chips');
      if (f.show && !f.show(v)) { box.innerHTML = ''; box.dataset.opts = ''; continue; }
      const sig = f.opts(v).join('|');
      if (box.dataset.opts === sig) continue;
      box.dataset.opts = sig;
      box.innerHTML = chipsHtml(f, v, v[f.k] || (f.remember && store.get(`${key}_${f.k}`)) || '');
    }
  }

  function update() {
    refreshOptions();
    const v = values();
    const missing = [], params = [...(F.fixed || [])];
    for (const f of F.fields) {
      const shown = !f.show || f.show(v);
      el(f.k).hidden = !shown;
      const hint = f.hint ? f.hint(v) : '';
      const hintEl = el(f.k).querySelector('.cl-hint');
      hintEl.hidden = !hint; hintEl.textContent = hint;
      el(f.k).classList.toggle('cl-flag', !!f.alert && v[f.k] === f.alert);
      if (!shown) { if (f.id && f.hidden) params.push([f.id, f.hidden]); continue; }
      if (!v[f.k] && on(f.req, v)) missing.push(f.label.toLowerCase().replace(/ \?$/, ''));
      if (f.remember && v[f.k]) store.set(`${key}_${f.k}`, v[f.k]);
      const value = v[f.k] || f.empty || '';
      if (f.id && value) params.push([f.id, value]);
    }
    if (F.extra) params.push(...F.extra(v));
    const go = root.querySelector('.cl-go'), msg = root.querySelector('.cl-bar p');
    const warn = F.warn ? F.warn(v) : '';
    if (missing.length) {
      go.setAttribute('aria-disabled', 'true'); go.href = '#';
    } else {
      go.removeAttribute('aria-disabled');
      go.href = F.url + params.map(([id, x]) => `&entry.${id}=${encodeURIComponent(x)}`).join('');
    }
    msg.className = missing.length || warn ? 'miss' : '';
    msg.textContent = [warn, missing.length ? 'À remplir : ' + missing.join(', ') : (warn ? '' : F.done || 'Vérifiez puis touchez Envoyer dans le formulaire.')].filter(Boolean).join(' ');
  }

  root.addEventListener('input', update);
  root.addEventListener('change', update);
  root.addEventListener('click', e => {
    const go = e.target.closest('.cl-go');
    if (!go) return;
    e.preventDefault();
    if (go.getAttribute('aria-disabled') !== 'true') openExternal(go.href);
  });

  // À chaque ouverture : formulaire neuf, avec ce que l'appli connaît déjà
  return function open() {
    root.innerHTML = `<div class="cl-wrap">
      <button class="cl-back${userAccess.hidden.includes('checklist') ? ' hidden' : ''}" type="button" onclick="showView('checklist')"><i class="ph ph-caret-left"></i> Tous les formulaires</button>
      <div class="cl-head"><span class="cl-tag">SMUR Beaujon</span><h2>${F.title}</h2><p>${F.intro}</p></div>
      <section class="cl-card">${F.fields.map(fieldHtml).join('')}</section>
      <div class="cl-bar"><a class="cl-go" href="#" aria-disabled="true">Ouvrir le formulaire</a><p role="status"></p></div>
    </div>`;
    for (const f of F.fields) {
      if (f.type === 'chips') {
        if (typeof f.opts !== 'function') el(f.k).querySelector('.cl-chips').innerHTML = chipsHtml(f, {}, f.remember ? store.get(`${key}_${f.k}`) : '');
      } else if (f.def) document.getElementById(fid(f.k)).value = f.def();
    }
    update();
  };
}

const openers = Object.fromEntries(Object.keys(FORMS).map(k => [k, makeForm(k)]));

window.loadGoogleForm = async function (key) {
  openers[key]();
  if (key !== 'check2027') return;
  try {
    profileAph = (await api('/api/profile')).aph || '';
    const input = document.getElementById('gf-check2027-aph');
    if (input && !input.value && profileAph) {
      input.value = profileAph;
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }
  } catch { /* saisie à la main */ }
};
})();
