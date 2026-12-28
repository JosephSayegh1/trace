// Daily targets. Source: Health Canada Dietary Reference Intakes tables.
// Rows: M/F = ages 14-18, 19-30, 31-50, 51-70, 71+ ; P/L = pregnancy, breastfeeding (19-50)
// ul: upper limits by the same age bands, only where the limit covers food as well as supplements.
const NUTRIENTS = [
  // key, name, short label, unit, group, M, F, P, L, upper limit
  ['fibre','Fibre','Fib','g','Macros',[38,38,38,30,30],[26,25,25,21,21],28,29],
  ['vitA','Vitamin A','A','µg','Vitamins',[900,900,900,900,900],[700,700,700,700,700],770,1300],
  ['vitC','Vitamin C','C','mg','Vitamins',[75,90,90,90,90],[65,75,75,75,75],85,120,[1800,2000,2000,2000,2000]],
  ['vitD','Vitamin D','D','µg','Vitamins',[15,15,15,15,20],[15,15,15,15,20],15,15,[100,100,100,100,100]],
  ['vitE','Vitamin E','E','mg','Vitamins',[15,15,15,15,15],[15,15,15,15,15],15,19],
  ['vitK','Vitamin K','K','µg','Vitamins',[75,120,120,120,120],[75,90,90,90,90],90,90],
  ['b1','B1 (thiamin)','B1','mg','Vitamins',[1.2,1.2,1.2,1.2,1.2],[1,1.1,1.1,1.1,1.1],1.4,1.4],
  ['b2','B2 (riboflavin)','B2','mg','Vitamins',[1.3,1.3,1.3,1.3,1.3],[1,1.1,1.1,1.1,1.1],1.4,1.6],
  ['b3','B3 (niacin)','B3','mg','Vitamins',[16,16,16,16,16],[14,14,14,14,14],18,17],
  ['b5','B5 (pantothenic acid)','B5','mg','Vitamins',[5,5,5,5,5],[5,5,5,5,5],6,7],
  ['b6','B6','B6','mg','Vitamins',[1.3,1.3,1.3,1.7,1.7],[1.2,1.3,1.3,1.5,1.5],1.9,2,[80,100,100,100,100]],
  ['b12','B12','B12','µg','Vitamins',[2.4,2.4,2.4,2.4,2.4],[2.4,2.4,2.4,2.4,2.4],2.6,2.8],
  ['folate','Folate','Fol','µg','Vitamins',[400,400,400,400,400],[400,400,400,400,400],600,500],
  ['choline','Choline','Cho','mg','Vitamins',[550,550,550,550,550],[400,425,425,425,425],450,550,[3000,3500,3500,3500,3500]],
  ['calcium','Calcium','Ca','mg','Minerals',[1300,1000,1000,1000,1200],[1300,1000,1000,1200,1200],1000,1000,[3000,2500,2500,2000,2000]],
  ['copper','Copper','Cu','µg','Minerals',[890,900,900,900,900],[890,900,900,900,900],1000,1300,[8000,10000,10000,10000,10000]],
  ['iron','Iron','Fe','mg','Minerals',[11,8,8,8,8],[15,18,18,8,8],27,9,[45,45,45,45,45]],
  ['magnesium','Magnesium','Mg','mg','Minerals',[410,400,420,420,420],[360,310,320,320,320],[350,350,360],[310,310,320]],
  ['manganese','Manganese','Mn','mg','Minerals',[2.2,2.3,2.3,2.3,2.3],[1.6,1.8,1.8,1.8,1.8],2,2.6,[9,11,11,11,11]],
  ['phosphorus','Phosphorus','P','mg','Minerals',[1250,700,700,700,700],[1250,700,700,700,700],700,700,[4000,4000,4000,4000,3000]],
  ['potassium','Potassium','K+','mg','Minerals',[3000,3400,3400,3400,3400],[2300,2600,2600,2600,2600],2900,2800],
  ['selenium','Selenium','Se','µg','Minerals',[55,55,55,55,55],[55,55,55,55,55],60,70,[400,400,400,400,400]],
  ['sodium','Sodium','Na','mg','Minerals',[1500,1500,1500,1500,1500],[1500,1500,1500,1500,1500],1500,1500,[2300,2300,2300,2300,2300]],
  ['zinc','Zinc','Zn','mg','Minerals',[11,11,11,11,11],[9,8,8,8,8],11,12,[34,40,40,40,40]]
].map(([key,name,short,unit,group,M,F,P,L,ul]) => ({key,name,short,unit,group,M,F,P,L,ul}));

// Energy equations: [constant, age, height cm, weight kg] for inactive, low active, active, very active
const ENERGY = {
  M:     [[753.07,-10.83,6.5,14.1],[581.47,-10.83,8.3,14.94],[1004.82,-10.83,6.52,15.91],[-517.88,-10.83,15.61,19.11]],
  F:     [[584.9,-7.01,5.72,11.71],[575.77,-7.01,6.6,12.14],[710.25,-7.01,6.54,12.34],[511.83,-7.01,9.07,12.56]],
  Mteen: [[-447.51,3.68,13.01,13.15],[19.12,3.68,8.62,20.28],[-388.19,3.68,12.66,20.46],[-671.75,3.68,15.38,23.25]],
  Fteen: [[55.59,-22.25,8.43,17.07],[-297.54,-22.25,12.77,14.73],[-189.55,-22.25,11.74,18.34],[-709.59,-22.25,18.22,14.25]],
  P:     [[1131.2,-2.04,.34,12.15],[693.35,-2.04,5.73,10.2],[-223.84,-2.04,13.23,8.15],[-779.72,-2.04,18.45,8.73]]
};
const SPLITS = { balanced:[50,20,30], protein:[45,30,25], lowerfat:[60,20,20] }; // carbs, protein, fat % (all within the DRI ranges)
const GOALS = { maintain:0, lose1:-275, lose2:-550, gain:275 };              // 7,700 kcal per kg, spread over 7 days

const ageBand = age => age < 19 ? 0 : age <= 30 ? 1 : age <= 50 ? 2 : age <= 70 ? 3 : 4;
const bmi = (kg, cm) => kg / (cm/100)**2;

function maintenance(p) {
  const run = ([c,a,h,w]) => c + a*p.age + h*p.cm + w*p.kg;
  if (p.status === 'pregnant' && p.weeks >= 14) {
    const b = bmi(p.preKg || p.kg, p.cm);
    const extra = b < 18.5 ? 300 : b < 25 ? 200 : b < 30 ? 150 : -50;
    return run(ENERGY.P[p.activity]) + 9.16*p.weeks + extra;
  }
  let kcal = run(ENERGY[p.sex + (p.age < 19 ? 'teen' : '')][p.activity]);
  if (p.status === 'bf1') kcal += 400;
  else if (p.status === 'bf2') kcal += 380;
  else if (p.age < 19) kcal += 20;
  return kcal;
}

// Returns {maintain, kcal, carbs, protein, fat, micro:{key:{target,limit}}, notes:[]}
function calcTargets(p) {
  const notes = [], maintain = maintenance(p), special = p.status && p.status !== 'none';
  let change = GOALS[p.goal] || 0;
  if (change < 0) {
    let why = '';
    if (p.age < 19) why = 'you are under 19';
    else if (special) why = 'you are pregnant or breastfeeding';
    else if (bmi(p.kg, p.cm) < 18.5) why = 'your weight is already low for your height';
    if (why) { change = 0; notes.push(`Set to maintain because ${why}. A doctor or dietitian can advise on weight changes.`); }
  }
  let kcal = maintain + change;
  const floor = Math.min(maintain, p.sex === 'M' ? 1500 : 1200);
  if (kcal < floor) { kcal = floor; notes.push('That pace would set calories very low, so the goal stops at a safer minimum.'); }
  kcal = Math.round(kcal/10)*10;

  const [c, pr, f] = SPLITS[p.split] || SPLITS.balanced;
  const perKg = p.status === 'pregnant' ? 1.1 : special ? 1.3 : p.age < 19 ? .85 : .8;
  const protein = Math.max(kcal*pr/400, perKg*p.kg), fat = kcal*f/900;
  const band = ageBand(p.age), micro = {};
  for (const n of NUTRIENTS) {
    let t = n[p.sex][band];
    if (special) { t = p.status === 'pregnant' ? n.P : n.L; if (Array.isArray(t)) t = t[band]; }
    let limit = n.ul ? n.ul[band] : null;
    if (n.key === 'phosphorus' && p.status === 'pregnant') limit = 3500;
    micro[n.key] = { target:t, limit };
  }
  return { maintain:Math.round(maintain), kcal, protein:Math.round(protein), fat:Math.round(fat),
           carbs:Math.max(0, Math.round((kcal - protein*4 - fat*9)/4)), micro, notes };
}
if (typeof module !== 'undefined') module.exports = { NUTRIENTS, calcTargets, maintenance };
