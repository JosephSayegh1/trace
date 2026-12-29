// ---------- storage: everything stays in this phone's browser database ----------
const MEALS = ['Breakfast','Lunch','Dinner','Snacks'];
const BLANK = { profile:null, draft:{step:0, units:'metric', activity:1, goal:'maintain', split:'balanced', status:'none'}, overrides:{}, theme:'dark', meals:[], foods:[], diary:{} };
let S = structuredClone(BLANK), db = null, DB = [];      // DB: the bundled food database
const SOURCES = { c:'Canadian Nutrient File', u:'USDA' };
const MORE = [['sugars','Sugars','g'],['satfat','Saturated fat','g'],['transfat','Trans fat','g'],['monofat','Monounsaturated fat','g'],['polyfat','Polyunsaturated fat','g'],['omega3','Omega-3','g'],['omega6','Omega-6 (linoleic)','g'],['cholesterol','Cholesterol','mg'],['caffeine','Caffeine','mg'],['alcohol','Alcohol','g'],['water','Water in food','g'],
  ...['Histidine','Isoleucine','Leucine','Lysine','Methionine','Phenylalanine','Threonine','Tryptophan','Valine'].map(n => [n.toLowerCase(), n, 'g'])];
async function loadFoods() {
  try {
    const [keys, ...rows] = await (await fetch('foods.json')).json();
    DB = rows.map(([id,name,alt,group,m,v,staple]) => index({ id, name, alt, group, m, staple, per:100, src:SOURCES[id[0]], n:Object.fromEntries(keys.map((k,i) => [k, v[i]])) }));
  } catch { DB = null; }
  if ($('#hits')) $('#hits').innerHTML = results();
}
const openDB = () => new Promise((ok, no) => {
  const r = indexedDB.open('trace', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error);
});
async function load() {
  try {
    db = await openDB();
    const saved = await new Promise((ok, no) => { const r = db.transaction('kv').objectStore('kv').get('state'); r.onsuccess = () => ok(r.result); r.onerror = () => no(r.error); });
    if (saved) S = { ...S, ...saved };
    navigator.storage?.persist?.();
  } catch { db = null; }
  S.foods.forEach(index);
}
const save = () => { if (!db) return; try { const t = db.transaction('kv', 'readwrite'); t.objectStore('kv').put(S, 'state'); t.commit?.(); } catch { db = null; } };

// ---------- helpers ----------
const $ = q => document.querySelector(q);
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const fmt = v => v >= 100 ? Math.round(v).toLocaleString('en-CA') : String(+v.toFixed(1));
const dayKey = d => `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2,6);
let tab = 'today', offset = 0, meal = 'Breakfast', query = '';
const viewDate = () => { const d = new Date(); d.setDate(d.getDate() + offset); return d; };
const dayName = () => offset === 0 ? 'Today' : offset === -1 ? 'Yesterday' : viewDate().toLocaleDateString('en-CA', {weekday:'short', month:'short', day:'numeric'});
const entries = () => S.diary[dayKey(viewDate())] || [];
const foodOf = e => S.foods.find(f => f.id === e.food);
const anyFood = id => S.foods.find(f => f.id === id) || DB?.find(f => f.id === id);
// Database foods hold amounts per 100 g; foods you create hold amounts per serving.
const times = (f, e) => f.per === 100 ? e.servings*(e.g ?? 1)/100 : e.servings;
const unitsOf = f => f.per === 100 ? [...f.m, ['grams', 1]] : [[f.serving, null]];
const portion = (f, e) => e.g === 1 ? `${fmt(e.servings)} g` : `${fmt(e.servings)} × ${e.unit || f.serving}`;
let filter = 'all', scanned = '';
let building = null, itemAt = -1, onEditor = false;         // the saved meal being made or edited
const mealNow = () => { const h = new Date().getHours(); return h < 11 ? 'Breakfast' : h < 16 ? 'Lunch' : h < 21 ? 'Dinner' : 'Snacks'; };

function goals() {
  const t = calcTargets(S.profile);
  for (const [k, v] of Object.entries(S.overrides)) (t.micro[k] ? t.micro[k].target = v : t[k] = v);
  return t;
}
// Adds one nutrient up. "known" counts foods that report it, so a gap is never shown as zero.
function total(key, list = entries()) {
  let sum = 0, known = 0;
  for (const e of list) { const f = foodOf(e), v = f?.n[key]; if (v != null) { sum += v*times(f, e); known++; } }
  return { sum, known, of:list.length };
}
const pct = (v, t) => t > 0 ? Math.round(v/t*100) : 0;
const bar = (v, t, hi) => `<div class="bar"><i class="${hi ? 'hi' : ''}" style="width:${Math.min(100, pct(v,t))}%"></i></div>`;

// ---------- sign-up ----------
const ACTIVITY = [['Mostly sitting','Desk, classes and driving, little walking'],['Lightly active','On your feet some of the day, or regular walks'],['Active','About an hour of moderate exercise most days'],['Very active','Hard training or physical work most days']];
const GOAL = [['maintain','Maintain weight','Eat about what you burn'],['lose1','Lose slowly','About 0.25 kg (½ lb) a week'],['lose2','Lose steadily','About 0.5 kg (1 lb) a week'],['gain','Gain slowly','About 0.25 kg (½ lb) a week']];
const picks = (name, items) => items.map(([v,t,d]) => `<button class="pick" data-set="${name}" data-v="${v}" aria-pressed="${String(S.draft[name]) === String(v)}"><b>${t}</b>${d ? `<span class="dim">${d}</span>` : ''}</button>`).join('');
const field = (k, label, extra = '') => `<label>${label}<input id="d-${k}" data-draft="${k}" type="number" inputmode="decimal" value="${esc(S.draft[k])}" ${extra}></label>`;

function draftProfile() {
  const d = S.draft, imp = d.units === 'imperial';
  return { age:+d.age, sex:d.sex, activity:+d.activity, goal:d.goal, split:d.split, units:d.units,
    cm: imp ? (+d.ft*12 + +(d.inch||0))*2.54 : +d.cm, kg: imp ? +d.lb/2.20462 : +d.kg,
    status: d.sex === 'F' ? d.status : 'none', weeks:+d.weeks || 0, preKg:(imp ? +d.preW/2.20462 : +d.preW) || 0 };
}
function stepProblem(i) {
  const p = draftProfile();
  if (i === 0) {
    if (!(p.age >= 14 && p.age <= 100)) return 'Enter an age from 14 to 100.';
    if (!p.sex) return 'Choose the option used for the calculation.';
    if (p.status !== 'none' && (p.age < 19 || p.age > 50)) return 'Pregnancy and breastfeeding targets here cover ages 19 to 50. A doctor or dietitian can set yours.';
    if (p.status === 'pregnant' && !(p.weeks >= 1 && p.weeks <= 42)) return 'Enter how many weeks pregnant, from 1 to 42.';
  }
  if (i === 1) {
    if (!(p.cm >= 120 && p.cm <= 230)) return 'Check the height.';
    if (!(p.kg >= 30 && p.kg <= 300)) return 'Check the weight.';
    if (p.status === 'pregnant' && !(p.preKg >= 30 && p.preKg <= 300)) return 'Enter the weight before pregnancy.';
  }
  return '';
}
function signup() {
  const d = S.draft, imp = d.units === 'imperial', i = d.step;
  const body = [
    () => `<h1>Let's set your targets</h1><p class="dim" style="margin-top:8px">Age and sex change how much of each vitamin and mineral you need. Your answers stay on this phone.</p>
      ${field('age','Age')}<div class="two">${picks('sex',[['M','Male'],['F','Female']])}</div>
      ${d.sex === 'F' ? `<label>Pregnant or breastfeeding?<select id="d-status" data-draft="status">${[['none','No'],['pregnant','Pregnant'],['bf1','Breastfeeding, 0 to 6 months'],['bf2','Breastfeeding, 7 to 12 months']].map(([v,t]) => `<option value="${v}" ${d.status === v ? 'selected' : ''}>${t}</option>`).join('')}</select></label>${d.status === 'pregnant' ? field('weeks','Weeks pregnant') : ''}` : ''}`,
    () => `<h1>Height and weight</h1><div class="seg">${[['metric','cm, kg'],['imperial','ft, lb']].map(([v,t]) => `<button data-set="units" data-v="${v}" aria-pressed="${d.units === v}">${t}</button>`).join('')}</div>
      ${imp ? `<div class="two">${field('ft','Feet')}${field('inch','Inches')}</div>${field('lb','Weight (lb)')}` : field('cm','Height (cm)') + field('kg','Weight (kg)')}
      ${d.sex === 'F' && d.status === 'pregnant' ? field('preW', `Weight before pregnancy (${imp ? 'lb' : 'kg'})`) : ''}`,
    () => `<h1>How active are you?</h1><p class="dim" style="margin-top:8px">Pick a normal week, not your best one.</p>${picks('activity', ACTIVITY.map((a,n) => [n,...a]))}`,
    () => `<h1>What's the goal?</h1>${picks('goal', GOAL)}<h2 style="margin-top:28px">Macro split</h2>${picks('split',[['balanced','Balanced','50% carbs, 20% protein, 30% fat'],['protein','Higher protein','45% carbs, 30% protein, 25% fat'],['lowerfat','Lower fat','60% carbs, 20% protein, 20% fat']])}`,
    () => { const t = calcTargets(draftProfile());
      return `<h1>${fmt(t.kcal)} calories a day</h1><p class="dim" style="margin-top:8px">You burn about ${fmt(t.maintain)} a day, from Health Canada's energy equation for your age, size and activity.</p>
      ${t.notes.map(n => `<p class="note">${n}</p>`).join('')}<div class="macros" style="margin-top:24px">${[['Protein',t.protein],['Carbs',t.carbs],['Fat',t.fat]].map(([n,v]) => `<div><div class="num">${v} g</div><span class="dim">${n}</span></div>`).join('')}</div>
      <h2 style="margin-top:28px">Vitamins and minerals</h2><div class="list">${NUTRIENTS.map(n => `<div class="row"><span>${n.name}</span><b>${fmt(t.micro[n.key].target)} ${n.unit}</b></div>`).join('')}</div>
      <p class="note">These are estimates for healthy people. If you have a medical condition, use targets from your doctor or dietitian. You can edit any of them later.</p>`; }
  ][i]();
  return `<div class="pad" style="padding-top:calc(24px + env(safe-area-inset-top))"><div class="steps">${[0,1,2,3,4].map(n => `<i class="${n <= i ? 'on' : ''}"></i>`).join('')}</div>${body}
    <p class="over" id="problem" role="alert" style="margin-top:14px"></p><button class="go" data-act="next">${i === 4 ? 'Start tracking' : 'Continue'}</button>${i ? '<button class="link" data-act="back" style="width:100%;text-align:center;margin-top:6px">Back</button>' : ''}</div>`;
}

// ---------- screens ----------
const dayBar = () => `<div class="day"><button data-act="prev" aria-label="Previous day">‹</button><span>${dayName()}</span><button data-act="nextday" aria-label="Next day" ${offset >= 0 ? 'disabled' : ''}>›</button></div>`;
const stems = g => `<button class="stems" data-tab="nutrients" aria-label="See all nutrients">${NUTRIENTS.map(n => { const t = g.micro[n.key], v = total(n.key).sum;
  return `<span class="${t.limit && v > t.limit ? 'hi' : ''}"><b><i style="height:${Math.min(100, pct(v,t.target))}%"></i></b></span>`; }).join('')}</button>`;

// The week as seven columns: each fills with that day's calories. Tap one to open the day.
function week(g) {
  const shown = viewDate(), start = offset - shown.getDay();
  return `<div class="week">${[0,1,2,3,4,5,6].map(i => { const o = start + i, d = new Date(); d.setDate(d.getDate() + o);
    const kcal = total('kcal', S.diary[dayKey(d)] || []).sum;
    return `<button data-day="${o}" ${o > 0 ? 'disabled' : ''} ${o === offset ? 'aria-current="date"' : ''} aria-label="${d.toLocaleDateString('en-CA', {weekday:'long', month:'long', day:'numeric'})}, ${fmt(kcal)} calories"><b><i style="height:${Math.min(100, pct(kcal, g.kcal))}%"></i></b><span>${d.toLocaleDateString('en-CA', {weekday:'short'}).slice(0,2)}</span><span class="num">${d.getDate()}</span></button>`; }).join('')}</div>`;
}
// Meals are marked by where the sun is
const SUN = { Breakfast:'<path d="M3 18h18M6 18a6 6 0 0 1 12 0M12 5v3M4.5 9.5l2 2M19.5 9.5l-2 2"/>', Lunch:'<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>', Dinner:'<path d="M19 14.5A8 8 0 1 1 9.5 5a6.5 6.5 0 0 0 9.5 9.5z"/>', Snacks:'<path d="M12 4l1.8 6.2L20 12l-6.2 1.8L12 20l-1.8-6.2L4 12l6.2-1.8z"/>' };
const mealTiles = () => `<div class="tiles">${MEALS.map(m => { const list = entries().filter(e => e.meal === m);
  return `<div class="tile"><button data-tab="diary" aria-label="${m}, open in diary"><svg viewBox="0 0 24 24">${SUN[m]}</svg><b>${m}</b><span class="dim">${list.length ? `${fmt(total('kcal', list).sum)} cal, ${list.length} ${list.length === 1 ? 'food' : 'foods'}` : 'Nothing yet'}</span></button><button class="plus" data-meal="${m}" aria-label="Add to ${m}">+</button></div>`; }).join('')}</div>`;

function today() {
  const g = goals(), eaten = total('kcal').sum, left = g.kcal - eaten, shades = ['#c9ec62','#8fd18a','#4fb391','#e9d66b'];
  const gaps = NUTRIENTS.filter(n => n.key !== 'sodium').map(n => ({n, t:g.micro[n.key].target, ...total(n.key)})).filter(x => x.known).sort((a,b) => a.sum/a.t - b.sum/b.t).slice(0,5);
  return `<section class="field">${dayBar()}${week(g)}<div class="left num">${fmt(Math.abs(left))} <small>calories ${left < 0 ? 'over' : 'left'}</small></div>
    <div class="strip">${MEALS.map((m,i) => `<i style="width:${Math.max(0, total('kcal', entries().filter(e => e.meal === m)).sum/Math.max(g.kcal, eaten)*100)}%;background:${shades[i]}"></i>`).join('')}</div>
    <p class="dim">${fmt(eaten)} eaten of ${fmt(g.kcal)}</p>
    <div class="macros">${[['Protein','protein'],['Carbs','carbs'],['Fat','fat']].map(([n,k]) => { const v = total(k).sum; return `<div><div class="num">${fmt(v)} g</div><span class="dim">${n}, of ${fmt(g[k])}</span>${bar(v,g[k])}</div>`; }).join('')}</div></section>
    <section class="pad">${backupDue() ? '<div class="note row" style="margin:0 0 16px"><span>It has been over a week since your last backup.</span><button class="link" data-act="gobackup" style="flex:none">Back up</button></div>' : ''}${mealTiles()}
    <button class="pick" data-act="chat" style="margin-top:12px"><b>Ask Gemini</b><span class="dim">What am I low on? What should I eat for dinner?</span></button>
    <h2 style="margin-top:30px">Vitamins and minerals</h2>${stems(g)}<p class="dim" style="margin-top:8px">One column each, fibre first. Full means target reached. Tap for details.</p>
    <h2 style="margin-top:30px">Furthest from target</h2>${gaps.length ? `<div class="list">${gaps.map(x => `<div><div class="row"><span>${x.n.name}</span><b>${pct(x.sum,x.t)}%</b></div>${bar(x.sum,x.t)}</div>`).join('')}</div>` : '<p class="dim" style="margin-top:8px">Log a food and your biggest gaps show here.</p>'}</section>`;
}
const entryRow = e => { const f = foodOf(e); return `<button class="row" data-edit="${e.id}"><span>${esc(f.name)}<span class="dim" style="display:block">${esc(portion(f, e))}</span></span><b>${fmt((f.n.kcal||0)*times(f, e))}</b></button>`; };
function entryRows(list) {
  const done = new Set();
  return list.map(e => {
    if (!e.batch) return entryRow(e);
    if (done.has(e.batch)) return ''; done.add(e.batch);
    const all = list.filter(x => x.batch === e.batch);
    return `<details class="group"><summary class="row"><span>${esc(e.from)}<span class="dim" style="display:block">Saved meal, ${all.length} ${all.length === 1 ? 'food' : 'foods'}</span></span><b>${fmt(total('kcal', all).sum)}</b></summary><div class="list">${all.map(entryRow).join('')}<button class="danger" data-unlog="${e.batch}">Remove whole meal</button></div></details>`;
  }).join('');
}
const yesterdays = m => { const d = viewDate(); d.setDate(d.getDate() - 1); return (S.diary[dayKey(d)] || []).filter(e => e.meal === m); };
function diary() {
  const g = goals(), eaten = total('kcal').sum;
  return `<section class="field">${dayBar()}<div class="row" style="margin-top:10px"><h1>Diary</h1><span class="num" style="font-size:20px">${fmt(eaten)} / ${fmt(g.kcal)}</span></div></section><section class="pad">${MEALS.map(m => {
    const list = entries().filter(e => e.meal === m);
    return `<div class="meal"><div class="row"><h2>${m}</h2><span>${fmt(total('kcal',list).sum)}</span></div><div class="list">${entryRows(list)}<div class="row"><button class="link" data-meal="${m}">Add food</button>${list.length ? `<button class="link" data-save="${m}">Save as a meal</button>` : yesterdays(m).length ? `<button class="link" data-copy="${m}">Copy yesterday</button>` : ''}</div></div></div>`; }).join('')}</section>`;
}
function nutrientRows(g, val, one) {
  return ['Macros','Vitamins','Minerals'].map(group => `<h2 style="margin-top:28px">${group === 'Macros' ? 'Fibre' : group}</h2><div class="list">${NUTRIENTS.filter(n => n.group === group).map(n => { const t = g.micro[n.key], v = val(n.key), hi = t.limit && v.sum > t.limit;
    const cover = !v.of ? '' : !v.known ? 'No data' : v.known < v.of ? `Data for ${v.known} of ${v.of} foods` : '';
    return `<div><div class="row"><span>${n.name}</span><span>${v.known || !v.of ? `<b>${fmt(v.sum)}</b> <span class="dim">/ ${fmt(t.target)} ${n.unit}</span>` : '<span class="dim">No data</span>'}</span></div>${bar(v.sum,t.target,hi)}${hi ? `<p class="over" style="font-size:14px;margin-top:5px">Above the ${fmt(t.limit)} ${n.unit} daily limit</p>` : cover && !one && v.known ? `<p class="dim" style="margin-top:5px">${cover}</p>` : ''}</div>`; }).join('')}</div>`).join('') + `<details><summary>Fats, sugars, amino acids and more</summary><div class="list">${MORE.map(([k,n,u]) => { const v = val(k); return `<div class="row"><span>${n}</span>${v.known ? `<span><b>${fmt(v.sum)}</b> <span class="dim">${u}</span></span>` : '<span class="dim">No data</span>'}</div>`; }).join('')}</div></details>`;
}
const nutrients = () => `<section class="field">${dayBar()}<h1 style="margin-top:10px">Nutrients</h1>${stems(goals())}</section><section class="pad" style="padding-top:0">${nutrientRows(goals(), k => total(k))}</section>`;
function more() {
  const g = goals(), row = (k,n,v,u) => `<label class="row" style="margin:0"><span>${n} (${u})</span><input id="t-${k}" data-target="${k}" type="number" inputmode="decimal" value="${v}" style="width:112px;margin:0"></label>`;
  return `<section class="field"><h1>More</h1></section><section class="pad"><h2>Your details</h2><p class="dim" style="margin:6px 0">Update your age, weight, activity or goal and the targets recalculate.</p><button class="link" data-act="redo">Edit details</button>
    <h2 style="margin-top:26px">Appearance</h2><div class="seg" style="margin-top:10px">${[['dark','Dark'],['light','Light'],['auto','Match phone']].map(([v,t]) => `<button data-look="${v}" aria-pressed="${S.theme === v}">${t}</button>`).join('')}</div>
    <h2 style="margin-top:26px">Targets</h2><p class="dim" style="margin:6px 0">Calculated from Health Canada's reference intakes. Clear a box to go back to the calculated number.</p><div class="list">${row('kcal','Calories',g.kcal,'kcal')}${row('protein','Protein',g.protein,'g')}${row('carbs','Carbs',g.carbs,'g')}${row('fat','Fat',g.fat,'g')}${NUTRIENTS.map(n => row(n.key,n.name,g.micro[n.key].target,n.unit)).join('')}</div>
    ${geminiSettings()}
    <h2 id="backup" style="margin-top:28px">Backup</h2><p class="dim" style="margin-top:6px">${S.backedUp ? `Last backup: ${new Date(S.backedUp).toLocaleDateString('en-CA', {month:'long', day:'numeric', year:'numeric'})}.` : 'No backup yet.'} The file holds your diary, foods, meals, details and targets.</p><button class="go" data-act="backup" style="margin-top:14px">Back up now</button><label class="link filepick">Restore from a backup<input id="b-file" type="file" accept=".json,application/json"></label><p class="dim" id="b-msg" role="status"></p>
    <h2 style="margin-top:28px">Food data</h2><p class="dim" style="margin-top:6px">Canadian Nutrient File, Health Canada, 2026. USDA FoodData Central, SR Legacy. Barcodes: <a class="link" href="https://world.openfoodfacts.org">Open Food Facts</a> contributors, under the Open Database License. Scanned values are entered by volunteers, so check them against the label.</p>
    <p class="note">${db ? 'Your diary is saved on this device only. Removing the app erases it, so keep a recent backup.' : 'This browser is not letting the app save, so entries disappear when it closes.'}</p></section>`;
}
const ICON = { today:'<path d="M4 20V11M9 20V5M14 20v-7M19 20V8"/>', diary:'<path d="M5 4h14v16H5zM9 9h6M9 14h6"/>', add:'<path d="M12 5v14M5 12h14"/>', nutrients:'<path d="M5 19C5 10 11 5 20 4c0 9-5 15-13 14M5 21c1-5 4-8 8-10"/>', more:'<path d="M4 7h16M4 12h16M4 17h10"/>' };
const nav = () => `<nav><div>${['today','diary','add','nutrients','more'].map(t => t === 'add' ? `<button class="add" data-act="add" aria-label="Add food"><svg viewBox="0 0 24 24">${ICON.add}</svg></button>` : `<button data-tab="${t}" ${tab === t ? 'aria-current="page"' : ''}><svg viewBox="0 0 24 24">${ICON[t]}</svg>${t[0].toUpperCase()+t.slice(1)}</button>`).join('')}</div></nav>`;
const draw = () => { if (S.theme === 'auto') delete document.documentElement.dataset.theme; else document.documentElement.dataset.theme = S.theme;
  $('#app').innerHTML = S.profile ? ({today,diary,nutrients,more})[tab]() + nav() : signup(); };

// ---------- sheets ----------
const sheet = html => { const d = $('#sheet'); d.innerHTML = `<div class="pad">${html}</div>`; if (!d.open) d.showModal(); d.scrollTop = 0; };
const close = () => $('#sheet').close();
const mealKcal = m => m.items.reduce((t, i) => { const f = foodOf(i); return t + (f.n.kcal||0)*times(f, i); }, 0)/m.makes;
function mealList() {
  const words = query.toLowerCase().trim(), hits = S.meals.filter(m => m.name.toLowerCase().includes(words)).sort((a,b) => (b.last||0) - (a.last||0));
  return `${hits.map(m => `<div class="row"><button data-open="${m.id}" style="flex:1"><b>${esc(m.name)}</b><span class="dim" style="display:block">${fmt(mealKcal(m))} cal${m.makes > 1 ? ' a serving' : ''}, ${m.items.length} ${m.items.length === 1 ? 'food' : 'foods'}</span></button><button class="quick" data-quick="${m.id}" aria-label="Log ${esc(m.name)}">Log</button></div>`).join('') || `<p class="dim">${S.meals.length ? 'No saved meal has that name.' : 'Group foods under one name, like "Usual breakfast", then log them all in one tap.'}</p>`}<button class="link" data-act="newmeal">New meal or recipe</button>`;
}
function results() {
  if (filter === 'meals') return mealList();
  const saved = new Set(S.foods.map(f => f.id));
  const mine = S.foods.filter(f => filter === 'fav' ? f.fav : filter === 'mine' ? f.per !== 100 : true);
  const hits = query.trim() ? search(filter === 'all' ? [...mine, ...(DB || []).filter(f => !saved.has(f.id))] : mine, query) : mine.sort((a,b) => (b.last||0) - (a.last||0)).slice(0, 30);
  if (hits.length) return (query.trim() ? '' : `<p class="dim" style="border:0;padding-bottom:0">${{all:'Recent',fav:'Favourites',mine:'Foods you created'}[filter]}</p>`) + hits.map(f => { const [unit, g] = unitsOf(f)[0], amt = g === 1 ? 100 : 1;
    return `<button class="row" data-food="${f.id}"><span>${esc(f.name)}<span class="dim" style="display:block">${esc(f.src || 'My food')}, ${Object.values(f.n).filter(v => v != null).length} nutrients</span></span><span style="text-align:end;flex:none;max-width:38%"><b>${f.n.kcal == null ? '–' : fmt(f.n.kcal*times(f, {servings:amt, g}))}</b><span class="dim" style="display:block">${g === 1 ? '100 g' : esc(unit)}</span></span></button>`; }).join('');
  if (!query.trim()) return `<p class="dim">${filter === 'all' ? 'Type a food, like "chicken breast" or "2% milk".' : filter === 'fav' ? 'Tap the star on a food to keep it here.' : 'Foods you create show here.'}</p>`;
  return `<p class="dim">${DB === null ? 'The food database could not load. Check your connection and reopen the app.' : DB.length ? 'Nothing matches. Try fewer words, or create the food.' : 'Loading foods…'}</p>`;
}
function addSheet() {
  query = ''; filter = 'all'; scanned = ''; onEditor = false; open = null;
  sheet(`<div class="row"><h2>Add to ${building ? esc(building.name || 'your meal') : meal}</h2><button class="link" data-act="close">Close</button></div><div class="find"><input id="q" type="search" autocomplete="off" autocorrect="off" aria-label="Search foods" placeholder="Search foods"><button class="scan" data-act="scan" aria-label="Scan a barcode"><svg viewBox="0 0 24 24"><path d="M4 8V5h3M17 5h3v3M20 16v3h-3M7 19H4v-3M8 9v6M11 9v6M13.5 9v6M16 9v6"/></svg>Scan</button></div>
    <div class="seg" style="margin-top:12px">${[['all','All'],['fav','Favourites'],['mine','My foods'], ...(building ? [] : [['meals','Meals']])].map(([v,t]) => `<button data-filter="${v}" aria-pressed="${filter === v}">${t}</button>`).join('')}</div><div class="list" id="hits">${results()}</div>${building ? '' : '<button class="pick" data-act="describe"><b>Describe or photograph it</b><span class="dim">Gemini finds the foods, you check them</span></button>'}<button class="go" data-act="create">Create a food</button>`);
}
// Make or edit a saved meal. "Makes" turns it into a recipe: log one serving of the whole pot.
function editor() {
  onEditor = true; const b = building, all = b.items.reduce((t, i) => { const f = foodOf(i); return t + (f.n.kcal||0)*times(f, i); }, 0);
  sheet(`<form id="mealform"><div class="row"><h2>${b.id ? 'Edit meal' : 'New meal'}</h2><button type="button" class="link" data-act="close">Cancel</button></div><label>Name<input id="m-name" required maxlength="60" placeholder="Usual breakfast" value="${esc(b.name)}"></label><label>Makes how many servings?<input id="m-makes" type="number" min="1" max="100" step="any" inputmode="decimal" required value="${b.makes}"></label><p class="dim" style="margin-top:6px">Leave at 1 for a meal you eat whole. For a recipe, enter how many servings the full pot makes.</p>
    <h2 style="margin-top:24px">Foods</h2><div class="list">${b.items.map((i,n) => { const f = foodOf(i); return `<button type="button" class="row" data-item="${n}"><span>${esc(f.name)}<span class="dim" style="display:block">${esc(portion(f, i))}</span></span><b>${fmt((f.n.kcal||0)*times(f, i))}</b></button>`; }).join('')}<button type="button" class="link" data-act="addfood">Add a food</button></div>
    <p class="note">${fmt(all)} calories in total</p><p class="over" id="m-bad" role="alert"></p><button class="go">Save meal</button>${b.id ? '<button type="button" class="danger" data-act="dropmeal" style="width:100%;text-align:center;margin-top:6px">Delete this meal</button>' : ''}</form>`);
}
const keepFields = () => { if ($('#m-name')) { building.name = $('#m-name').value; building.makes = +$('#m-makes').value || 1; } };
function mealSheet(m) {
  onEditor = false;
  sheet(`<form id="logmeal" data-id="${m.id}"><div class="row"><h2>${esc(m.name)}</h2><button type="button" class="link" data-act="close">Close</button></div><p class="dim">${fmt(mealKcal(m))} calories ${m.makes > 1 ? `a serving, makes ${fmt(m.makes)}` : 'in total'}</p>
    <div class="two"><label>${m.makes > 1 ? 'Servings eaten' : 'How much of it'}<input id="g-n" type="number" min="0.01" step="any" inputmode="decimal" required value="1"></label><label>Meal<select id="g-m">${MEALS.map(x => `<option ${x === meal ? 'selected' : ''}>${x}</option>`).join('')}</select></label></div>
    <div class="seg">${[['0.5','Half'],['1','One'],['2','Double']].map(([v,t]) => `<button type="button" data-amount="${v}">${t}</button>`).join('')}</div><button class="go">Add to diary</button>
    <h2 style="margin-top:26px">Foods</h2><div class="list">${m.items.map(i => { const f = foodOf(i); return `<div class="row"><span>${esc(f.name)}<span class="dim" style="display:block">${esc(portion(f, i))}</span></span><b>${fmt((f.n.kcal||0)*times(f, i))}</b></div>`; }).join('')}</div><button type="button" class="link" data-act="editmeal">Edit meal</button><p class="dim">Editing changes future logs only. To change one day, edit the foods in your diary.</p></form>`);
}
const plain = i => ({ food:i.food, servings:i.servings, unit:i.unit, g:i.g });
function logMeal(m, amount, slot) {
  const batch = uid(), day = S.diary[dayKey(viewDate())] ||= [];
  for (const i of m.items) day.push({ ...plain(i), id:uid(), at:Date.now(), meal:slot, servings:+(i.servings*amount/m.makes).toPrecision(8), batch, from:m.name });
  m.last = Date.now(); save(); close(); draw();
}
function scanSheet() {
  onEditor = false;
  sheet(`<div class="row"><h2>Scan a barcode</h2><button class="link" data-act="close">Close</button></div><div class="cam"><video id="cam" playsinline muted></video><i></i></div><div class="row"><p id="scan-msg" role="status" class="dim">Opening the camera…</p><button class="link" data-act="torch" id="torch" hidden>Light</button></div>
    <form id="typed" class="find"><input id="code" inputmode="numeric" pattern="[0-9]{8,14}" required aria-label="Barcode number" placeholder="Or type the number"><button class="scan">Look up</button></form><button class="link" data-act="add2" style="margin-top:12px">Search instead</button>`);
  const say = t => { if ($('#scan-msg')) $('#scan-msg').textContent = t; };
  if (!navigator.mediaDevices?.getUserMedia) return say('The camera is not available here. Type the number under the barcode.');
  const video = $('#cam');
  video.onplaying = () => { say('Hold the barcode inside the frame.'); $('#torch').hidden = !stream?.getVideoTracks()[0]?.getCapabilities?.().torch; };
  startCamera(video, findCode).catch(e => say(e.name === 'NotAllowedError' ? 'Camera access is off. Allow it for Trace, or type the number under the barcode.' : 'The scanner could not start. Type the number under the barcode.'));
}
async function findCode(code) {
  const known = S.foods.find(f => f.code === code); if (known) return foodSheet(known);
  const msg = $('#scan-msg'); if (msg) msg.textContent = `Looking up ${code}…`;
  try {
    const f = await lookup(code); if (!msg.isConnected || !$('#sheet').open) return;
    if (f) return foodSheet(index(f));
    query = ''; scanned = code; createSheet();
  } catch { if (msg.isConnected) msg.textContent = `Could not reach the product database for ${code}. Check your connection, then look it up again.`; if ($('#code')) $('#code').value = code; }
}
const NUM = (k, label) => `<label>${label}<input id="f-${k}" data-n="${k}" type="number" min="0" step="any" inputmode="decimal"></label>`;
const createSheet = () => (onEditor = false, sheet(`<form id="newfood"><div class="row"><h2>New food</h2><button type="button" class="link" data-act="close">Close</button></div>${scanned ? '<p class="note">That product is not listed yet. Copy its label once and the next scan will find it.</p>' : ''}<label>Name<input id="f-name" required maxlength="80" value="${esc(query)}"></label><label>One serving is<input id="f-serving" required maxlength="40" placeholder="1 cup (240 g)"></label>
  <div class="two">${NUM('kcal','Calories')}${NUM('protein','Protein (g)')}${NUM('carbs','Carbs (g)')}${NUM('fat','Fat (g)')}</div><details><summary>Fibre, vitamins and minerals</summary><p class="dim">Leave a box empty if you don't know it. It counts as "no data", not zero.</p><div class="two">${NUTRIENTS.map(n => NUM(n.key, `${n.name} (${n.unit})`)).join('')}</div></details><button class="go">Save food</button></form>`));
let open = null;                                             // the food on the sheet
function foodSheet(f, e) {
  open = f; onEditor = false;
  const units = unitsOf(f); let pick = e ? units.findIndex(u => u[1] === (e.g ?? null) && (u[1] === 1 || u[0] === (e.unit ?? f.serving))) : 0; if (pick < 0) pick = 0;
  sheet(`<form id="log" data-entry="${e ? e.id : ''}"><div class="row"><h2>${esc(f.name)}</h2><button type="button" class="link" data-act="close" style="flex:none">Close</button></div><div class="row"><span class="dim">${esc(f.src || 'My food')}</span><button type="button" class="link" data-act="star" aria-pressed="${!!f.fav}">${f.fav ? '★ Favourite' : '☆ Add to favourites'}</button></div>
    ${f.src === 'Open Food Facts' ? '<p class="note" style="margin-top:4px">Check these numbers against the label. Volunteers enter them.</p>' : ''}
    <div class="two"><label>Amount<input id="l-s" type="number" min="0.01" step="any" inputmode="decimal" required value="${e ? e.servings : units[0][1] === 1 ? 100 : 1}"></label>${building ? '' : `<label>Meal<select id="l-m">${MEALS.map(m => `<option ${m === (e ? e.meal : meal) ? 'selected' : ''}>${m}</option>`).join('')}</select></label>`}</div>
    <label>Measure<select id="l-u">${units.map((u,i) => `<option value="${i}" ${i === pick ? 'selected' : ''}>${esc(u[0])}${u[1] && u[1] !== 1 ? ` (${fmt(u[1])} g)` : ''}</option>`).join('')}</select></label>
    <button class="go">${e ? 'Save changes' : building ? 'Add to meal' : 'Add to diary'}</button>${e ? `<button type="button" class="danger" data-act="remove" style="width:100%;text-align:center;margin-top:6px">Remove from ${building ? 'meal' : 'diary'}</button>` : ''}<div id="facts"></div></form>`);
  facts();
}
const chosen = () => { const [unit, g] = unitsOf(open)[+$('#l-u').value]; return { servings:+$('#l-s').value || 0, unit, g }; };
function facts() {
  const x = times(open, chosen()), v = k => ({ sum:(open.n[k]||0)*x, known:open.n[k] != null ? 1 : 0, of:1 });
  const wide = $('#facts details')?.open;
  $('#facts').innerHTML = `<div class="macros" style="margin-top:24px;grid-template-columns:repeat(4,1fr);gap:10px">${[['Calories','kcal',''],['Protein','protein',' g'],['Carbs','carbs',' g'],['Fat','fat',' g']].map(([n,k,u]) => `<div><div class="num" style="font-size:20px">${v(k).known ? fmt(v(k).sum)+u : 'No data'}</div><span class="dim">${n}</span></div>`).join('')}</div>${nutrientRows(goals(), v, true)}`;
  if (wide) $('#facts details').open = true;
}
// Keeps a copy of any food you use, so the diary never depends on the database file or a connection.
const keep = f => { if (!S.foods.includes(f)) S.foods.push(f); return f; };

// ---------- backup ----------
const dayCount = d => Object.values(d).filter(x => x.length).length;
const backupDue = () => { const days = Object.keys(S.diary).filter(k => S.diary[k].length).sort(); return days.length > 2 && Date.now() - (S.backedUp || new Date(days[0]).getTime()) > 7*864e5; };
async function backup() {
  const say = t => { if ($('#b-msg')) $('#b-msg').textContent = t; };
  const text = JSON.stringify({ app:'trace', version:1, savedAt:new Date().toISOString(), state:{ ...S, foods:S.foods.map(({w, aw, ...f}) => f) } });
  const file = new File([text], `trace-backup-${dayKey(new Date())}.json`, { type:'application/json' });
  try {
    if (navigator.canShare?.({ files:[file] })) await navigator.share({ files:[file] });
    else { const a = document.createElement('a'); a.href = URL.createObjectURL(file); a.download = file.name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 60000); }
    S.backedUp = Date.now(); save(); draw(); say('Backup made. Keep the file somewhere other than this phone, like iCloud Drive or email.');
  } catch (e) { say(e.name === 'AbortError' ? 'Backup cancelled.' : 'The backup file could not be saved here.'); }
}
// Checks a backup file piece by piece, so a damaged file can't break the app.
function readBackup(text) {
  const j = JSON.parse(text), s = j.state; if (j.app !== 'trace' || j.version !== 1 || !s?.profile) throw new Error('not a backup');
  const id = v => { if (!/^[\w-]{1,40}$/.test(v)) throw new Error('id'); return v; }, num = v => { if (typeof v !== 'number' || !isFinite(v)) throw new Error('number'); return v; };
  const foods = s.foods.map(f => { id(f.id); String(f.name); Object.values(f.n).forEach(v => v === null || num(v)); (f.m || []).forEach(m => num(m[1])); return index({ ...f, name:String(f.name) }); }), has = new Set(foods.map(f => f.id));
  const item = e => { if (!has.has(e.food)) throw new Error('food'); num(e.servings); if (e.g != null) num(e.g); return e; };
  const diary = {}; for (const [k, list] of Object.entries(s.diary)) { if (!/^\d{4}-\d\d-\d\d$/.test(k)) throw new Error('day'); diary[k] = list.map(e => { id(e.id); if (e.batch) id(e.batch); if (!MEALS.includes(e.meal)) throw new Error('meal'); return item(e); }); }
  const meals = (s.meals || []).map(m => { id(m.id); m.items.forEach(item); if (!(num(m.makes) > 0)) throw new Error('makes'); return { ...m, name:String(m.name) }; });
  Object.values(s.overrides || {}).forEach(num); ['age','cm','kg','activity'].forEach(k => num(s.profile[k])); if (!['M','F'].includes(s.profile.sex)) throw new Error('sex');
  return { ...structuredClone(BLANK), ...s, foods, diary, meals, theme:['dark','light','auto'].includes(s.theme) ? s.theme : 'dark' };
}
let incoming = null;
async function pickBackup(file) {
  try { incoming = readBackup(await file.text()); } catch { incoming = null; return $('#b-msg').textContent = 'That file is not a working Trace backup. Nothing was changed.'; }
  sheet(`<h2>Restore this backup?</h2><p style="margin-top:12px">It has ${dayCount(incoming.diary)} days of diary, ${incoming.foods.length} foods and ${incoming.meals.length} saved meals.</p><p class="note">It replaces everything in Trace now: ${dayCount(S.diary)} days, ${S.foods.length} foods and ${S.meals.length} saved meals.</p><button class="go" data-act="restore">Replace with backup</button><button class="link" data-act="close" style="width:100%;text-align:center;margin-top:6px">Cancel</button>`);
}

// ---------- events ----------
const ACTS = {
  next() { const d = S.draft, bad = stepProblem(d.step); if (bad) return $('#problem').textContent = bad;
    if (d.step < 4) d.step++; else { S.profile = draftProfile(); S.overrides = {}; tab = 'today'; } save(); draw(); scrollTo(0,0); },
  back() { S.draft.step--; save(); draw(); scrollTo(0,0); },
  redo() { S.draft.step = 0; S.profile = null; save(); draw(); scrollTo(0,0); },
  prev() { offset--; draw(); }, nextday() { if (offset < 0) offset++; draw(); },
  add() { meal = mealNow(); addSheet(); }, add2() { stopCamera(); addSheet(); },
  close() { if (building && !onEditor) editor(); else close(); }, create: createSheet, backup,
  gobackup() { tab = 'more'; draw(); $('#backup').scrollIntoView(); },
  restore() { S = incoming; incoming = null; offset = 0; tab = 'today'; save(); close(); draw(); },
  newmeal() { building = { name:'', makes:1, items:[] }; editor(); },
  editmeal() { const m = S.meals.find(x => x.id === $('#logmeal').dataset.id); building = { ...m, items:m.items.map(plain) }; editor(); },
  addfood() { keepFields(); itemAt = -1; addSheet(); },
  dropmeal() { S.meals = S.meals.filter(m => m.id !== building.id); save(); close(); }, scan: scanSheet, torch: toggleTorch,
  chat: chatSheet, describe: describeSheet, connect() { keySheet(); }, newchat() { chat = []; chatSheet(); },
  dropkey() { G = { ...G, key:'', models:[] }; chat = []; saveKey(); draw(); },
  keepfound() { building = { name:found.name, makes:found.makes, items:foundItems() }; editor(); },
  star() { keep(open).fav = !open.fav; save(); const b = $('[data-act=star]'); b.textContent = open.fav ? '★ Favourite' : '☆ Add to favourites'; b.setAttribute('aria-pressed', open.fav); },
  remove() { if (building) { building.items.splice(itemAt, 1); return editor(); }
    const id = $('#log').dataset.entry, k = dayKey(viewDate()); S.diary[k] = entries().filter(e => e.id !== id); save(); close(); draw(); }
};
document.addEventListener('click', ev => {
  const b = ev.target.closest('button'); if (!b) return; const d = b.dataset;
  if (d.act) ACTS[d.act]();
  else if (d.tab) { tab = d.tab; draw(); scrollTo(0,0); }
  else if (d.day) { offset = +d.day; draw(); }
  else if (d.look) { S.theme = d.look; save(); draw(); }
  else if (d.set) { S.draft[d.set] = d.v; save(); draw(); }
  else if (d.meal) { meal = d.meal; addSheet(); }
  else if (d.edit) { const e = entries().find(x => x.id === d.edit); foodSheet(foodOf(e), e); }
  else if (d.open) mealSheet(S.meals.find(m => m.id === d.open));
  else if (d.quick) logMeal(S.meals.find(m => m.id === d.quick), 1, meal);
  else if (d.amount) $('#g-n').value = d.amount;
  else if (d.item) { keepFields(); itemAt = +d.item; const i = building.items[itemAt]; foodSheet(foodOf(i), i); }
  else if (d.save) { building = { name:'', makes:1, items:entries().filter(e => e.meal === d.save).map(plain) }; editor(); }
  else if (d.copy) { const list = yesterdays(d.copy), ids = {}; (S.diary[dayKey(viewDate())] ||= []).push(...list.map(e => ({ ...e, id:uid(), at:Date.now(), ...(e.batch ? { batch:ids[e.batch] ||= uid() } : {}) }))); save(); draw(); }
  else if (d.unlog) { S.diary[dayKey(viewDate())] = entries().filter(e => e.batch !== d.unlog); save(); draw(); }
  else if (d.filter) { filter = d.filter; document.querySelectorAll('[data-filter]').forEach(x => x.setAttribute('aria-pressed', x === b)); $('#hits').innerHTML = results(); }
  else if (d.span) { span = d.span; chatSheet(); }
  else if (d.ask) ask(d.ask);
  else if (d.cut) { found.items.splice(+d.cut, 1); found.items.length ? reviewSheet() : describeSheet(); }
  else if (d.food) foodSheet(anyFood(d.food));
});
document.addEventListener('input', ev => {
  const t = ev.target;
  if (t.dataset.draft) { S.draft[t.dataset.draft] = t.value; save(); if (t.tagName === 'SELECT') draw(); }
  if (t.id === 'q') { query = t.value; $('#hits').innerHTML = results(); }
  if (t.dataset.grams) { found.items[+t.dataset.grams].grams = +t.value || 0; sumFound(); }
  if (t.id === 'l-s') facts();
  if (t.id === 'l-u') { const grams = chosen().g === 1; if (grams !== (+$('#l-s').value > 20)) $('#l-s').value = grams ? 100 : 1; facts(); }
});
document.addEventListener('change', ev => {
  if (ev.target.id === 'b-file') { const f = ev.target.files[0]; ev.target.value = ''; if (f) pickBackup(f); return; }
  if (ev.target.id === 'w-photo') { const f = ev.target.files[0]; ev.target.value = ''; if (f) setPhoto(f); return; }
  if (ev.target.id === 'g-model') { G.model = ev.target.value; return saveKey(); }
  if (ev.target.dataset.pick) { found.items[+ev.target.dataset.pick].pick = +ev.target.value; return sumFound(); }
  const k = ev.target.dataset.target; if (!k) return; const v = parseFloat(ev.target.value);
  if (v > 0) S.overrides[k] = v; else delete S.overrides[k]; save(); draw();
});
document.addEventListener('submit', ev => {
  ev.preventDefault();
  if (ev.target.id === 'newfood') {
    const n = {}; document.querySelectorAll('[data-n]').forEach(i => n[i.dataset.n] = i.value === '' ? null : +i.value);
    const f = { id:uid(), name:$('#f-name').value.trim(), serving:$('#f-serving').value.trim(), n, used:0, last:Date.now() };
    if (scanned) f.code = scanned;
    S.foods.push(index(f)); scanned = ''; save(); foodSheet(f);
  } else if (ev.target.id === 'mealform') {
    keepFields(); const b = building; b.name = b.name.trim();
    if (!b.name || !b.items.length) return $('#m-bad').textContent = b.name ? 'Add at least one food.' : 'Give the meal a name.';
    const old = S.meals.find(m => m.id === b.id); if (old) Object.assign(old, b); else S.meals.push({ ...b, id:uid(), last:Date.now() });
    save(); close(); draw();
  } else if (ev.target.id === 'logmeal') {
    logMeal(S.meals.find(m => m.id === ev.target.dataset.id), +$('#g-n').value, $('#g-m').value);
  } else if (ev.target.id === 'log' && building) {
    const f = keep(open), i = { food:f.id, ...chosen() }; f.last = Date.now();
    if (itemAt >= 0) building.items[itemAt] = i; else building.items.push(i);
    save(); editor();
  } else if (ev.target.id === 'keyform') connect();
  else if (ev.target.id === 'ask') ask($('#c-q').value);
  else if (ev.target.id === 'describe') describe();
  else if (ev.target.id === 'review') logFound();
  else if (ev.target.id === 'typed') {
    stopCamera(); findCode($('#code').value.trim());
  } else {
    const f = keep(open), k = dayKey(viewDate()), id = ev.target.dataset.entry, vals = { ...chosen(), meal:$('#l-m').value };
    if (id) Object.assign(entries().find(e => e.id === id), vals); else { (S.diary[k] ||= []).push({ id:uid(), food:f.id, at:Date.now(), ...vals }); f.used = (f.used||0) + 1; }
    f.last = Date.now();
    save(); close(); draw();
  }
});
$('#sheet').addEventListener('close', () => { stopCamera(); building = null; onEditor = false; run++; });
load().then(loadKey).then(draw).then(loadFoods);
if ('serviceWorker' in navigator && location.protocol === 'https:' || location.hostname === 'localhost') navigator.serviceWorker?.register('sw.js').catch(() => {});
