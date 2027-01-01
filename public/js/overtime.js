// Dépassement horaire : formulaire Google du SMUR, pré-rempli. L'agent indique sa
// fin de service réelle, l'appli calcule le dépassement. SMUR, nom et date sont
// remplis d'office. Pour mettre à jour le formulaire : changer OT_FORM (entry.*).
(function () {
const OT_FORM = {
  url: 'https://docs.google.com/forms/d/e/1FAIpQLSdFpDhYfpKH8M6eyrxG4fkocrLbeNnq0eEZyerYN5hGTGwoGA/viewform?usp=pp_url',
  smur: 950103303, nom: 2000042623, date: 1608348259, amplitude: 524591933,
  fin: 486833707, depassement: 1692170853, motif: 410629918,
  autre: 802842933, garde: 374905627, drm: 1700924904,
};
// `value` : libellé exact de l'option dans le formulaire Google.
// Sans `start` (AUTRE) : l'agent décrit l'horaire et saisit la durée lui-même.
const SHIFTS = [
  { label: '7h - 19h', value: '07H 19H', start: '07:00', end: '19:00' },
  { label: '7h30 - 19h30', value: '07H30  19H30', start: '07:30', end: '19:30' },
  { label: '8h - 20h', value: '08H 20H', start: '08:00', end: '20:00' },
  { label: '8h - 18h', value: '08H 18H', start: '08:00', end: '18:00' },
  { label: '9h - 18h', value: '09H 18H', start: '09:00', end: '18:00' },
  { label: '19h - 7h (nuit)', value: '19H 07H', start: '19:00', end: '07:00' },
  { label: '19h30 - 7h30 (nuit)', value: '19H30  07H30', start: '19:30', end: '07:30' },
  { label: 'Autre', value: 'AUTRE (Visite médicale ; réunion ; exercice ;......)' },
];
const SOURCES = [['Garde GESTIME', 'Gestime'], ['Garde ARTEMIHS', 'Artemihs']];
const SMUR_CODE = 'BJN';

const $ = id => document.getElementById(id);
const pad = n => String(n).padStart(2, '0');
const minutes = hhmm => { const [h, m] = hhmm.split(':').map(Number); return h * 60 + m; };
const shift = () => SHIFTS.find(s => s.value === document.querySelector('input[name="otShift"]:checked')?.value) || SHIFTS[0];

// Minutes de dépassement, comptées depuis le début du service pour gérer le
// passage de minuit : 7h-19h fini à 1h donne 6h, 19h-7h fini à 8h30 donne 1h30.
// Une fin pendant le service ne donne aucun dépassement.
const sinceStart = (s, hhmm) => (minutes(hhmm) - minutes(s.start) + 1440) % 1440;
function overtimeMinutes(s, real) {
  return Math.max(0, sinceStart(s, real) - sinceStart(s, s.end));
}
const formatDuration = m => `${Math.floor(m / 60)}h${pad(m % 60)}`; // 90 -> 1h30
const formatClock = hhmm => { const [h, m] = hhmm.split(':'); return `${Number(h)}h${m === '00' ? '' : m}`; }; // 19:30 -> 19h30, 18:00 -> 18h

function update() {
  const s = shift();
  const real = $('otEnd').value;
  const date = $('otDate').value;
  const motif = $('otMotif').value;
  const other = $('otOther').value.trim();
  const nom = userInfo?.nom || '';
  const free = !s.start; // amplitude AUTRE
  const plan = $('otPlan').value.trim();
  const drm = $('otDrm').value.trim();
  const source = document.querySelector('input[name="otSource"]:checked')?.value || '';
  $('otPlanField').classList.toggle('hidden', !free);
  $('otDurField').classList.toggle('hidden', !free);
  $('otEndField').classList.toggle('hidden', free);
  $('otOtherField').classList.toggle('hidden', motif !== '__other_option__');
  $('otEndHelp').textContent = free ? '' : `Fin prévue : ${formatClock(s.end)}`;

  const over = free ? ($('otDur').value ? minutes($('otDur').value) : 0) : real ? overtimeMinutes(s, real) : 0;
  const result = $('otResult');
  result.classList.toggle('none', !over);
  result.innerHTML = over
    ? `<span>${free ? 'Dépassement' : 'Dépassement calculé'}</span><strong>${formatDuration(over)}</strong>`
    : `<span>${free ? 'Saisissez la durée du dépassement' : real ? `Pas de dépassement : fin réelle avant ou à ${formatClock(s.end)}` : 'Saisissez la fin réelle pour calculer le dépassement'}</span>`;

  const missing = [];
  if (!nom) missing.push('nom du compte');
  if (!date) missing.push('date');
  if (free && !plan) missing.push('horaire et motif');
  if (!source) missing.push('Gestime ou Artemihs');
  if (!over) missing.push(free ? 'durée du dépassement' : 'heure de fin après la fin prévue');
  if (motif === '__other_option__' && !other) missing.push('motif');
  if (!drm) missing.push('numéro DRM');

  const go = $('otGo'), msg = $('otMsg');
  if (missing.length) {
    go.setAttribute('aria-disabled', 'true');
    go.href = '#';
    msg.className = 'miss';
    msg.textContent = 'À remplir : ' + missing.join(', ');
    return;
  }
  const params = [
    [OT_FORM.smur, SMUR_CODE], [OT_FORM.nom, nom], [OT_FORM.date, date], [OT_FORM.amplitude, s.value],
    [OT_FORM.garde, source], [OT_FORM.drm, drm], free ? [OT_FORM.autre, plan] : [OT_FORM.fin, formatClock(real)], [OT_FORM.depassement, formatDuration(over)], [OT_FORM.motif, motif],
  ].map(([id, v]) => `entry.${id}=${encodeURIComponent(v)}`);
  if (motif === '__other_option__') params.push(`entry.${OT_FORM.motif}.other_option_response=${encodeURIComponent(other)}`);
  go.removeAttribute('aria-disabled');
  go.href = OT_FORM.url + '&' + params.join('&');
  // Service de jour fini après minuit, ou très long dépassement : souvent une
  // faute de frappe (une nuit, elle, finit toujours après minuit)
  const afterMidnight = !free && minutes(s.start) < minutes(s.end) && minutes(real) < minutes(s.start);
  msg.className = afterMidnight || over > 360 ? 'miss' : '';
  msg.textContent = afterMidnight
    ? `Fin après minuit : ${formatDuration(over)}. Vérifiez l'heure et la date.`
    : over > 360
      ? `${formatDuration(over)} de dépassement : vérifiez l'heure saisie.`
      : `${formatDuration(over)} de dépassement. Vérifiez puis touchez Envoyer dans le formulaire.`;
}

// À chaque ouverture : date du jour, 7h-19h, motif PRIMAIRE, fin réelle à saisir
window.loadOvertime = function () {
  const now = new Date();
  $('otDate').value = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  $('otName').textContent = userInfo ? `${userInfo.nom} ${userInfo.prenom}` : '';
  $('otShift').innerHTML = SHIFTS.map((s, i) =>
    `<label><input type="radio" name="otShift" value="${s.value}"${i === 0 ? ' checked' : ''}><span>${s.label}</span></label>`).join('');
  // Toujours à choisir : l'appli ne sait pas où la garde est posée
  $('otSource').innerHTML = SOURCES.map(([v, l]) => `<label><input type="radio" name="otSource" value="${v}"><span>${l}</span></label>`).join('');
  ['otEnd', 'otDur', 'otPlan', 'otDrm'].forEach(id => { $(id).value = ''; });
  $('otMotif').value = 'PRIMAIRE';
  $('otOther').value = '';
  update();
};

const view = $('view-overtime');
view.addEventListener('input', update);
view.addEventListener('change', update);
$('otGo').addEventListener('click', e => {
  e.preventDefault();
  if ($('otGo').getAttribute('aria-disabled') !== 'true') openExternal($('otGo').href);
});
})();
