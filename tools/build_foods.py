"""Builds foods.json from the Canadian Nutrient File 2026 and USDA SR Legacy CSV files.
Usage: python3 tools/build_foods.py <cnf folder> <sr legacy folder> foods.json
Each line: [id, name, other names, group, [[measure, grams], ...], [amount per 100 g, in KEYS order]]"""
import csv, json, re, sys
from collections import defaultdict
cnf, sr, out = sys.argv[1:4]
rows = lambda p: csv.DictReader(open(p, encoding='utf-8-sig'))

# app nutrient -> (source nutrient number, multiplier). Both sources share these numbers.
KEYS = {'kcal':208,'protein':203,'carbs':205,'fat':204,'fibre':291,'vitA':320,'vitC':401,'vitD':328,'vitE':323,'vitK':430,
 'b1':404,'b2':405,'b3':409,'b5':410,'b6':415,'b12':418,'folate':435,'choline':421,'calcium':301,'copper':312,'iron':303,
 'magnesium':304,'manganese':315,'phosphorus':305,'potassium':306,'selenium':317,'sodium':307,'zinc':309,
 'sugars':269,'satfat':606,'monofat':645,'polyfat':646,'transfat':605,'omega3':None,'omega6':None,'cholesterol':601,'water':255,'caffeine':262,'alcohol':221,
 'histidine':512,'isoleucine':503,'leucine':504,'lysine':505,'methionine':506,'phenylalanine':508,'threonine':502,'tryptophan':501,'valine':510}

def values(a):
    def get(key, num):
        if key == 'copper':                      # mg in the files, targets are in µg
            return a[312]*1000 if 312 in a else None
        if key == 'b3':                          # niacin equivalents: preformed niacin + tryptophan / 60
            if 409 in a: return a[409]
            return a[406] + a.get(501, 0)*1000/60 if 406 in a else None
        if key == 'omega3':                      # ALA + EPA + DPA + DHA
            ala = a.get(851, a.get(619))
            return None if ala is None else ala + a.get(629,0) + a.get(631,0) + a.get(621,0)
        if key == 'omega6': return a.get(675, a.get(618))   # linoleic acid
        return a.get(num)
    return [None if v is None else float(f'{v:.6g}') for v in (get(k, n) for k, n in KEYS.items())]

# Everyday foods that should come first, with the plain words people type for them
STAPLES = {'c125':'egg','c129':'fried egg','c130':'boiled egg hard-boiled','c133':'scrambled egg','c61':'2% milk','c113':'whole milk homo','c114':'skim milk','c63':'1% milk','u171304':'greek yogurt','u170894':'greek yogurt 0%',
 'c2534':'almonds raw','c3183':'salmon cooked','c3182':'salmon raw','c842':'grilled chicken breast cooked','c841':'chicken breast raw','u168878':'white rice cooked','c4497':'brown rice cooked','c4294':'honey','c4318':'white sugar','c1439':'oats oatmeal dry','c1414':'oatmeal cooked porridge','c3403':'soy sauce','c6175':'maple syrup','u171284':'plain yogurt','c2920':'cola coke pop','c2943':'beer','c4517':'whole wheat pasta spaghetti cooked','c3399':'peanut butter','c6289':'natural peanut butter',
 'c2694':'ground beef cooked','c2687':'lean ground beef cooked','c6144':'sirloin steak grilled cooked','c3393':'lentils cooked','c3390':'chickpeas cooked','c7061':'canned chickpeas','c3377':'black beans cooked','c3418':'tofu firm','c4067':'whole wheat bread','c4066':'white bread',
 'c3671':'plain bagel','c4464':'pasta spaghetti cooked noodles','c118':'butter salted','c2873':'coffee black','c2909':'tea black','u175180':'shrimp cooked','c1783':'pork chop cooked','c5407':'bacon cooked fried','c6872':'turkey breast cooked','c2399':'mushrooms','c2590':'walnuts','c5860':'cheese pizza','c4962':'pepperoni pizza',
 'c110':'mozzarella','c120':'cottage cheese','c108':'feta','c40':'parmesan','c119':'cheddar','c2478':'baked potato','c2506':'boiled potato','c2460':'tomato','c5917':'quinoa cooked','c139':'sour cream','c2068':'corn cooked','c2116':'romaine lettuce','c2398':'iceberg lettuce','c2413':'green bell pepper','c2484':'red bell pepper',
 'c422':'olive oil','c451':'canola oil','c3131':'canned tuna','c3195':'cod cooked','c7231':'protein powder whey shake','u173864':'ham sliced','c4049':'flour tortilla wrap','c1475':'cheerios','c1511':'avocado','c1722':'orange','c1573':'grapes','c531':'mayo','c2494':'ketchup','c3935':'pancakes','c4000':'waffles','c1185':'hot dog','c854':'chicken thigh cooked','c851':'chicken thigh skin cooked'}

def tidy(measures):
    seen, res = set(), []
    for name, g in measures:
        name = re.sub(r'\s+', ' ', name).strip()
        if g <= 0 or name.lower() in seen or re.fullmatch(r'[\d.]+ ?g', name): continue
        seen.add(name.lower()); res.append([name, round(g, 3)])
    res.sort(key=lambda m: bool(re.match(r'[\d.]+ ?ml', m[0])))      # household measures before plain ml
    return res[:12]

foods, covered = [], set()
amounts = defaultdict(dict)
for r in rows(cnf + '/Nutrient_Amount.csv'): amounts[r['Food_Code']][int(r['Nutrient_Code'])] = float(r['Nutrient_Amount'])
names = {r['Measure_Code']: r['Measure_Description_and_Unit_EN'] for r in rows(cnf + '/Measure_Name.csv')}
meas = defaultdict(list)
for r in rows(cnf + '/Measure_Weight_Conversion.csv'):
    if r['Measure_Type_Code'] == '6' and r['Measure_Code'] in names: meas[r['Food_Code']].append((names[r['Measure_Code']], float(r['Measure_Weight_Conversion'])))
groups = {r['CNF_Food_Group_Code']: r['CNF_Food_Group_Description_EN'] for r in rows(cnf + '/CNF_Food_Group.csv')}
for r in rows(cnf + '/Food_Name.csv'):
    c = r['Food_Code']
    if r['USDA_NDB_Code'].strip().isdigit(): covered.add(int(r['USDA_NDB_Code']))
    foods.append(['c'+c, r['Food_Description_EN'].strip(), r['Alternate_Description_EN'].strip(), groups[r['CNF_Food_Group_Code']], tidy(meas[c]), values(amounts[c])])

number = {r['id']: int(float(r['nutrient_nbr'])) for r in rows(sr + '/nutrient.csv') if r['nutrient_nbr']}
units = {r['id']: r['name'] for r in rows(sr + '/measure_unit.csv')}
ndb = {r['fdc_id']: int(r['NDB_number']) for r in rows(sr + '/sr_legacy_food.csv')}
cats = {r['id']: r['description'] for r in rows(sr + '/food_category.csv')}
amounts, meas = defaultdict(dict), defaultdict(list)
for r in rows(sr + '/food_nutrient.csv'):
    if r['nutrient_id'] in number and r['amount']: amounts[r['fdc_id']][number[r['nutrient_id']]] = float(r['amount'])
for r in rows(sr + '/food_portion.csv'):
    u = '' if r['measure_unit_id'] == '9999' else units[r['measure_unit_id']]
    meas[r['fdc_id']].append((f"{float(r['amount'] or 1):g} {u} {r['portion_description']} {r['modifier']}", float(r['gram_weight'])))
for r in rows(sr + '/food.csv'):
    i = r['fdc_id']
    if ndb.get(i) in covered: continue            # the Canadian entry replaces its USDA original
    foods.append(['u'+i, r['description'].strip(), '', cats[r['food_category_id']], tidy(meas[i]), values(amounts[i])])

for x in foods:
    if x[0] in STAPLES: x[2] = (x[2] + ' ' + STAPLES[x[0]]).strip(); x.append(1)
missing = set(STAPLES) - {x[0] for x in foods}
if missing: print('missing staples', missing)

with open(out, 'w', encoding='utf-8') as f:
    f.write('[\n' + json.dumps(list(KEYS)) + ',\n' + ',\n'.join(json.dumps(x, ensure_ascii=False, separators=(',',':')) for x in foods) + '\n]\n')
print(len(foods), 'foods,', sum(x[0][0]=='c' for x in foods), 'Canadian,', sum(not x[4] for x in foods), 'without measures')
