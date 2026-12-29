# Trace

A calorie and micronutrient tracker that installs on an iPhone Home Screen. No accounts, no server: the diary stays on the phone.

- `targets.js` daily targets from Health Canada's reference tables and energy equations
- `search.js` food search with typo handling and ranking
- `scan.js` barcode camera and product lookup
- `gemini.js` optional questions and photo logging through Gemini, with the user's own key kept on their phone
- `app.js` screens, diary, saved meals, backup and storage
- `tools/build_foods.py` builds `foods.json` from the source CSV files

Data: Canadian Nutrient File, Health Canada, 2026; USDA FoodData Central SR Legacy (public domain); Open Food Facts (ODbL) for barcodes. Barcode reader: zxing-wasm (see `vendor/`).
