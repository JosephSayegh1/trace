// Barcode scanner: reads the camera with ZXing, then looks the product up on Open Food Facts.
let stream = null, reader = null;
function loadReader() {
  return reader ||= new Promise((ok, no) => {
    const s = document.createElement('script'); s.src = 'vendor/zxing.js'; s.onerror = () => { reader = null; no(new Error('reader')); };
    s.onload = () => { ZXingWASM.prepareZXingModule({ overrides:{ locateFile:(f, dir) => f.endsWith('.wasm') ? 'vendor/zxing_reader.wasm' : dir + f } }); ok(ZXingWASM); };
    document.head.append(s);
  });
}
function stopCamera() { stream?.getTracks().forEach(t => t.stop()); stream = null; }

// Calls found(code) once. Throws if the camera can't open.
async function startCamera(video, found) {
  stopCamera();
  const mine = await navigator.mediaDevices.getUserMedia({ audio:false, video:{ facingMode:'environment', width:{ideal:1280}, height:{ideal:720} } });
  if (!video.isConnected || !video.closest('dialog').open) return mine.getTracks().forEach(t => t.stop());
  stream = mine; video.srcObject = mine; await video.play();
  const lib = await loadReader(), c = document.createElement('canvas'), g = c.getContext('2d', { willReadFrequently:true });
  let before = '';
  while (stream === mine && video.isConnected) {
    if (video.videoWidth) {
      c.width = video.videoWidth; c.height = video.videoHeight; g.drawImage(video, 0, 0);
      const [hit] = await lib.readBarcodes(g.getImageData(0, 0, c.width, c.height), { formats:['EAN13','EAN8','UPCA','UPCE'], tryHarder:true, maxNumberOfSymbols:1 });
      if (stream !== mine) return;
      if (hit?.text && hit.text === before) { stopCamera(); return found(hit.text); }   // two matching reads avoid a misread digit
      before = hit?.text || '';
    }
    await new Promise(r => setTimeout(r, 120));
  }
}
async function toggleTorch() {
  const t = stream?.getVideoTracks()[0]; if (!t) return;
  await t.applyConstraints({ advanced:[{ torch: !t.getSettings().torch }] }).catch(() => {});
}

// Open Food Facts gives every nutrient in grams per 100 g; the app uses mg or µg for most.
const OFF = { protein:['proteins',1], carbs:['carbohydrates',1], fat:['fat',1], fibre:['fiber',1], sugars:['sugars',1], satfat:['saturated-fat',1], transfat:['trans-fat',1], monofat:['monounsaturated-fat',1], polyfat:['polyunsaturated-fat',1], omega3:['omega-3-fat',1], omega6:['omega-6-fat',1],
  cholesterol:['cholesterol',1e3], sodium:['sodium',1e3], potassium:['potassium',1e3], calcium:['calcium',1e3], iron:['iron',1e3], magnesium:['magnesium',1e3], phosphorus:['phosphorus',1e3], zinc:['zinc',1e3], manganese:['manganese',1e3], copper:['copper',1e6], selenium:['selenium',1e6], caffeine:['caffeine',1e3],
  vitA:['vitamin-a',1e6], vitC:['vitamin-c',1e3], vitD:['vitamin-d',1e6], vitE:['vitamin-e',1e3], vitK:['vitamin-k',1e6], b1:['vitamin-b1',1e3], b2:['vitamin-b2',1e3], b3:['vitamin-pp',1e3], b5:['pantothenic-acid',1e3], b6:['vitamin-b6',1e3], b12:['vitamin-b12',1e6], folate:['vitamin-b9',1e6], choline:['choline',1e3] };
function fromOFF(p, code) {
  const raw = p.nutriments || {}, num = k => raw[k] === undefined || raw[k] === '' || !isFinite(raw[k]) ? null : +raw[k], n = {};
  n.kcal = num('energy-kcal_100g') ?? (num('energy_100g') == null ? null : num('energy_100g')/4.184);
  for (const [k, [name, times]] of Object.entries(OFF)) { const v = num(name + '_100g'); n[k] = v == null ? null : +(v*times).toPrecision(6); }
  if (n.kcal == null && n.protein == null && n.carbs == null) return null;      // listed, but without nutrition facts
  const g = +p.serving_quantity, brand = (p.brands || '').split(',')[0].trim();
  return { id:'b'+code, code, name:[brand, p.product_name].filter(Boolean).join(' ') || 'Product '+code, alt:'', group:'Packaged', src:'Open Food Facts', per:100, m: g > 0 ? [[p.serving_size || `1 serving (${g} g)`, g]] : [], n };
}
// Resolves to a food, or null when the product isn't listed. Throws when offline or the site fails.
async function lookup(code) {
  const r = await fetch(`https://world.openfoodfacts.org/api/v2/product/${code}.json?fields=product_name,brands,serving_size,serving_quantity,nutriments`);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error('lookup');
  const j = await r.json();
  return j.product ? fromOFF(j.product, code) : null;
}
if (typeof module !== 'undefined') module.exports = { fromOFF };
