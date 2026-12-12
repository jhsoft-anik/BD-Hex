# BD Hex — Asset Inventory (তোমার দেওয়া সব ফাইল)

সর্বশেষ আপডেট: 2026-12-12 ব্যাচ যাচাই করা হয়েছে।
মোট এই ব্যাচে: **390টি zip-ফাইল + 2টি loose GLB = 392 আইটেম, ~172 MB raw**
(সব .glb binary format, শুধু Ship ব্যতিক্রম — নিচে দেখো)

ব্যবহারের নিয়ম: সরাসরি GLB গুলো গেমে বসবে। নতুন বানাতে হলে এই
প্যাকগুলোর স্টাইল reference হিসেবে রেখে Forma দিয়ে simple same-style
মডেল বানানো হবে (scripts: `tools/sculta/`).

---

## 1. প্যাক অনুযায়ী component list

### City Kit (31 GLB, 1.3 MB) — শহরের বিল্ডিং
- Large Building ×7 variant, Low Building ×9, Low Wide ×2,
  Small Building ×6, Skyscraper ×6, Sign Hospital ×1
- ব্যবহার: division/district টাউনের বিল্ডিং (উচ্চতা অনুযায়ী ভাগ)

### Modular Train Pack (11 GLB, 3.0 MB) — ট্রেন
- Locomotive Front, Locomotive Passenger Carriage, Locomotive Wagon
- High Speed Front, High Speed Wagon
- Cargo Train Front, Cargo Train Wagon, Cargo Train Container, Cargo Train Coal Conta
- Railway Track Straight, Railway Track Curve
- ব্যবহার: Dhaka metro (elevated নয় — ground track) + মালবাহী ট্রেন

### Low Poly Military Vehicles (9 GLB, 1.3 MB) — সামরিক যান
- Tank, Light Tank, Helicopter, Jeep, Truck, Ambulance Car,
  Military Boat, Military Motorbike, Bike
- ব্যবহার: army/cantonment vehicles, rescue

### Premium Models — now free! (7 GLB, 4.9 MB)
- Mazda RX-7 (sports car), Soldier (static), 9mm Pistol,
  Double Barrel Shotgun, Zombie (animated), Dragon Rigged,
  Hyper Casual Character (animated)
- ব্যবহার: Mazda → sports car; Soldier → guard NPC;
  Zombie/Dragon → বাদ (off-theme)

### Ultimate Guns Pack (25 GLB, 1.7 MB) — অস্ত্র
- Assault Rifle ×3 variant, Pistol ×4, Revolver ×3, Shotgun ×4,
  Sniper Rifle ×4, Submachine Gun ×2, Bullpup
- Parts: Scope, Bipod, Tripod, Bayonet
- ব্যবহার: held weapons (প্রতি WeaponType-এ ১টা করে বাছাই)

### FPS Pack (14 GLB, 4.7 MB) — অস্ত্র + মিলিটারি ট্রাক
- AKM, Mossberg 590A1, Rigged Glock, Grenade, C4, Combat Knife,
  Gun Case, Gun Case Weapons, M939 Truck (large)
- Fps Rig / Fps Rig AKM / Rigged Fps Arms — first-person rig,
  আমাদের third-person গেমে অকাজের, বাদ
- ব্যবহার: AKM/shotgun বিকল্প, M939 সামরিক ট্রাক

### Office Pack (125 GLB, 12.1 MB) — ইন্টেরিয়র আসবাব
- Desk ×5 variant, Standing/Adjustable Desk, Office Chair, Chair ×2,
  Computer, Monitor, Keyboard, Mouse, Laptop bag, Phone ×2, Printer,
  Couch ×3, Coffee Table, Table ×3, Cabinet, File Cabinet, Shelf ×3,
  Book Stack, Binder, Notebook, Clipboard, Lamp/Light ×5,
  Ceiling Fan, Clock, Calendar ×2, Whiteboard, Message Board,
  Dartboard + Darts, Table Tennis, Water Cooler, Vending Machine,
  Toilet/Bathroom set, Bed/Cabinet set, Plant ×4, Rug ×2,
  Wall Art ×5, Curtains, Fire Extinguisher, CCTV Camera,
  Briefcase, Mug/Cup ×4, Soda Can, Tissue Box, Trash Bin ×3,
  Ladder, Coat Rack, Sticky Notes, Pens, Stapler, Rubiks Cube,
  MS Gundam (রোবট মডেল — বাদ)
- ব্যবহার: enterable interiors (দোকান/অফিস/বাসা) সাজানো

### Low Poly Outdoor Decorations (52 GLB, 3.7 MB) — বাইরের প্রপ
- Gazebo, Bridge, Water Fountain, Statue ×8 variant, Garden Lamp,
  Lamp, Bamboo, Tree, Bonsai, Flower Bed ×5, Flower Pot ×7,
  Flowers, Hanging Flower Pot, Japanese Sedge, Grill, Fire Place,
  Chiminea, Parasol, Pillar, Chair, Table ×3, Sleepbed,
  Bird House, Rock ×5, Bottle, Cup/Tea Cup
- ব্যবহার: পার্ক, প্লাজা, বাড়ির উঠান, রেস্ট হাউস

### Ultimate Stylized Nature Pack (12 GLB group-files, 23.9 MB)
- প্রতি ফাইলে ৫টি variant mesh: Trees, Pine Trees, Palm Trees,
  Birch Trees, Maple Trees, Dead Trees ×2, Rocks,
  Bushes, Flower Bushes, Flowers, Grass
- ব্যবহার: mesh-index দিয়ে ভাগ করে বন/পাহাড়ের গাছ (pack v2 পদ্ধতি)

### Stylized Nature MegaKit (68 GLB, 85.1 MB) — প্রকৃতি (সবচেয়ে বড় প্যাক)
- Tree ×5 variant, Twisted Tree ×5, Pine ×5, Dead Tree ×5,
  Bush, Bush with Flowers, Plant ×3, Plant Big ×2,
  Fern, Clover ×2, Tall Grass, Grass, Grass Wispy ×2,
  Flower Petal ×5, Flower Single ×2, Flower Group ×2,
  Mushroom ×2, Rock Medium ×3, Pebble Round ×5, Pebble Square ×6,
  Rock Path (Round/Square, Thin/Wide/Small) ×10
- ⚠️ অনেক ফাইলে টেক্সচার ভারী (ছোট মডেলেও ~800KB texture) —
  বাছাই করে কম সংখ্যক নিতে হবে (pack-এ curated subset)
- ব্যবহার: গ্রাম/বন/পাহাড়ের গাছপালা ও ground scatter

### Desert Tiles (5 GLB, 1.3 MB) — বালির টাইল
- Dunes Tile, Dunes Tile 2/3/4, Dunes Path Tile
- ব্যবহার: Cox's Bazar সৈকত, Saint Martin, Barind শুষ্ক এলাকা

### Animated Animal Pack (12 GLB, 11.6 MB) — পশু (সব animated)
- Horse ×2 (Brown/White), Cow, Bull, Donkey, Deer, Stag,
  Fox, Wolf, Husky, Shiba Inu, Alpaca
- clips: Idle, Walk, Gallop, Eating, Attack...
- ব্যবহার: গ্রাম/খামার/বন-জঙ্গলের প্রাণী

### Animated Fish Bundle (7 GLB, 0.5 MB) — মাছ (সব Swim animated)
- Fish ×3, Shark, Whale, Dolphin, Manta Ray
- ব্যবহার: নদী/হাওর/সমুদ্রে মাছ, fishing-এর লক্ষ্য

### Ultimate Modular Men Pack (11 GLB, 16.7 MB) — মানুষ (সব animated rig)
- Adventurer, Astronaut, Beach Character, Business Man,
  Casual Character, Farmer, Hoodie Character, King,
  Punk, Swat, Worker
- clips: Idle, Walk, Run, Punch, Wave ইত্যাদি (24টি পর্যন্ত)
- ব্যবহার: NPC variety — কৃষক, ব্যবসায়ী, শ্রমিক, SWAT, পর্যটক

### Loose GLB ফাইল (zip ছাড়া সরাসরি)
- **Spaceship by Quaternius** (105 KB) — স্পেসশিপ যান
- **plane 2 by Jake Blakeley** (54 KB) — biplane (সামনা −Z)

### Ship by Quaternius (1 ফাইল, 0.5 MB) — ⚠️ শুধু .FBX
- `Ship_Large.fbx` — এটা GLB নয়, আমাদের loader FBX পড়তে পারে না।
  GLB version download করে দিলে যোগ হবে; আপাতত Forma দিয়ে একই
  স্টাইলের ship বানানো হয়েছে (JO Land-এ ব্যবহৃত)

---

## 2. Category অনুযায়ী সারসংক্ষেপ

| Category | আইটেম | Format অবস্থা |
|---|---|---|
| বিল্ডিং/শহর | 31 (City Kit) | ✅ GLB ready |
| যানবাহন (রাস্তা) | Military 9 + Premium Mazda 1 + FPS M939 1 | ✅ GLB ready |
| যানবাহন (আকাশ/পানি) | Plane 1, Spaceship 1, Military Boat+Heli (Military pack-এ) | ✅ GLB ready |
| ট্রেন | 11 | ✅ GLB ready (track straight+curve) |
| মানুষ (animated) | 11 Men + Soldier/Zombie (Premium) | ✅ GLB, skin+clips আছে |
| পশু (animated) | 12 | ✅ GLB, skin+clips আছে |
| মাছ (animated) | 7 | ✅ GLB, Swim clip আছে |
| অস্ত্র | 25 Guns + 14 FPS + Premium 2 | ✅ GLB (FPS rig গুলো বাদে) |
| গাছ/প্রকৃতি | MegaKit 68 + UltNature 12 files (~60 variant) | ✅ GLB (group files mesh-index দিয়ে ভাগ করতে হয়) |
| বাইরের প্রপস | 52 | ✅ GLB ready |
| ইন্টেরিয়র আসবাব | 125 | ✅ GLB ready |
| মাটি/বালি টাইল | 5 | ✅ GLB ready |
| Ship | 1 | ❌ FBX only — GLB লাগবে |

মোট: **392 আইটেম** (391 GLB + 1 FBX), ~172 MB raw।
Duplicate নোট: Train Pack ও Spaceship/Plane আগের ব্যাচেরই একই ফাইল;
Men Pack-এর Adventurer আগের City Pack-এর Adventurer-এর কাছাকাছি;
Premium-এর Mazda আগের loose Mazda-র হুবহু একই ফাইল।

---

## 3. কোন asset গুলো এখনো লাগবে (তুমি online খুঁজে দিলে ভালো হয়)

**সবচেয়ে জরুরি:**
1. **City Pack zip** (আগের ব্যাচেরটা) — এই ব্যাচে নেই। ওতে আছে:
   বাড়ি/দোকানের বিল্ডিং (8), সাধারণ কার ×2, Sports Car, SUV,
   Pickup, Bus, Van, Police Car + 33 প্রপ (bench, traffic light,
   bus stop, billboard...)। পুরনো upload-এ ফাইলটা আছে, চাইলে
   আবার পাঠাতে পারো বা আমি ওখান থেকেই নেব।
2. **Rickshaw GLB** — বাংলাদেশি সাজানো রিকশা (low-poly GLB)
3. **CNG auto-rickshaw GLB** — আসল বাংলাদেশি CNG-র মতো
4. **Ship-এর GLB version** — Quaternius Ship-এর .glb download
5. **Road tiles** — straight / corner / T-junction / crosswalk /
   sidewalk টাইল (City Kit-এ রাস্তা নেই, City Pack-এ শুধু Road Bits sheet)

**থাকলে ভালো:**
6. **Nouka / country boat + ferry boat** GLB (নদী পারাপার, গ্রামের নৌকা)
7. **Metro elevated viaduct + station** GLB (Dhaka MRT-র জন্য)
8. **Paddy field / tea garden / haor plants** GLB (ধানক্ষেত, চা-বাগান)
9. **Wildlife**: কুমির (সুন্দরবন), বানর, হাতি — animated হলে ভালো
10. **Bangladesh landmark GLB** যেকোনো low-poly: parliament,
    Shaheed Minar, Lalbagh, Ahsan Manzil, জাতীয় মসজিদ —
    না পেলে Forma দিয়ে simple same-style বানাবো

এগুলোর মধ্যে ২, ৩, ১০ (landmark) — না পেলেও সমস্যা নেই:
তোমার দেওয়া pack গুলোকে reference রেখে Forma দিয়ে simple
same-style মডেল তৈরি করে দেব, যেমন JO Land-এ Rickshaw/CNG/Ship
বানিয়েছিলাম।

---

## 4. Batch 2 (2026-12-12) — নতুন ফাইল

### Kenney Road Block Kit (317 GLB, 22.7 MB raw) ✅ ROAD TILES SOLVED
- GLB format-এ **317টি road/terrain tile**: straight, corner,
  junction, crossing, roundabout, hill, bridge (high/low/long/short
  + railing), dirt-path সিরিজ, pavement সিরিজ, rail সিরিজ,
  water/coast সিরিজ, terrain-grass/sand, tunnel, pillar, tree, rocks
- একই সেট FBX (.fbx) ও OBJ+MTL (.obj) format-এও আছে — GLB-ই ব্যবহার হবে
- ব্যবহার: শহর/গ্রামের রাস্তার টাইল, ব্রিজ, নদীর পাড়, rail line

### KayKit City Builder Bits (296 ফাইল) — ⚠️ OBJ+MTL সেট
- 61টি OBJ মডেল (+61 MTL): building A–H (+withoutBase variant),
  base, bench, box A/B, bush, dumpster, firehydrant, trash A/B,
  streetlight, trafficlight A/B/C, watertower
- **Cars (আলাদা wheel সহ):** car_hatchback, car_police,
  car_sedan, car_stationwagon, car_taxi — প্রতিটার body + ৪টি
  wheel আলাদা OBJ (wheel positioned in car space — spin-ready)
- Road tiles: road_corner, road_corner_curved, road_junction,
  road_straight, road_straight_crossing, road_tsplit
- একই মডেল FBX (82) ও glTF (.gltf+.bin, 41) format-এও আছে
- ব্যবহার: OBJ+MTL গুলো Sculta দিয়ে GLB-তে convert করে নেওয়া হবে
  (নিচের PLANE conversion-এ proof হয়েছে)

### Characters PSX 1.2 (412 ফাইল, 87 MB) — ❌ শুধু FBX
- 276 FBX character (No-Rig + Rigged folders: Police, Firefighter,
  Doctor, HM, Female/Male variants...) + 136 PNG texture
- **GLB/OBJ version নেই** — আমাদের loader FBX পড়তে পারে না।
  একই সোর্স থেকে GLB বা OBJ download করে দিলে ব্যবহার করা যাবে;
  আপাতত Modular Men-এর GLB character গুলোই NPC হিসেবে যথেষ্ট

### PLANE.obj + PLANE.mtl (19.4 MB + 11 KB) ✅ GLB CONVERTED
- Blender-exported বড় airliner: 203,467 verts, 111,942 faces, 59 materials
- Sculta দিয়ে `load("PLANE.obj") | decimate(0.15)` + `--no-strict`
  করে game-ready GLB বানানো হয়েছে:
  `assets-source/converted/plane_airliner.glb` (641 KB, ~17k faces)
- ⚠️ Decimate ছাড়া/বেশি decimate-এ non-manifold হয় — 0.15-এ warning
  সহ export হয়, গেমে loader normalize করে চালাবে
- `3d-model.obj` (zip-এর ভেতরে একটা OBJ, 28k verts) — এটাও একটা
  airliner; একইভাবে decimate করে `airliner2.glb` (268 KB) বানানো হয়েছে

### D3D-LoPolyPeopleVol1 Sample (5 ফাইল)
- ১টা low-poly মানুষের OBJ (876 KB) + 2টা texture PNG + MTL
- ব্যবহার: স্কেলে reference / crowd placeholder; OBJ→GLB convert করা যাবে

---

## 5. আপডেটেড wishlist (এখনো যা লাগবে)

আগের তালিকা থেকে **road tiles ✅ solved** (Kenney), **City Pack ✅ পাওয়া গেছে**।
বাকি:
1. **Rickshaw GLB** — বাংলাদেশি সাজানো রিকশা (না পেলে Forma দিয়ে বানাবো)
2. **CNG auto-rickshaw GLB** — না পেলে Forma দিয়ে বানাবো
3. **Ship-এর GLB version** — Quaternius Ship-এর .glb (FBX-এর বদলে)
4. **Nouka / দেশি নৌকা + ferry boat GLB**
5. **Metro elevated viaduct + station GLB** (Kenney-তে ground rail আছে, elevated নেই)
6. **Paddy field / tea garden / haor plants** GLB
7. **Wildlife**: কুমির, বানর, হাতি (animated হলে ভালো)
8. **Bangladesh landmark GLB** — না পেলে Forma দিয়ে simple same-style বানাবো
9. **PSX Characters-এর GLB/OBJ version** (এখন শুধু FBX) — optional, Men pack-এর GLB দিয়েই চলবে

---

## 6. Batch 3 (2026-12-12) — loose OBJ ফাইল তিনটি

সবগুলোই `.obj` (MTL ছাড়া) — Sculta দিয়ে `--no-strict` এ GLB convert
করা হয়েছে, ফলাফল `assets-source/converted/`-এ রাখা:

| Original | Converted | কী মডেল | নোট |
|---|---|---|---|
| `The+City.obj` (1.5 MB, 14k verts) | `city_block.glb` (223 KB, decimate 0.4) | শহরের skyline relief-এর মতো মডেল (buildings+sidewalks materials) | Orientation অদ্ভুত (flat relief-এর মতো) — ব্যবহারের আগে integration-এ যাচাই লাগবে |
| `03.obj` (1.6 MB, 9.8k verts) | `tower03.glb` (682 KB, decimate 0.3) | আধুনিক glass tower building (Glass/Mirror materials) | File-এ tall axis Y — Sculta pipe-এ শুয়ে আছে; integration-এ pitch ঠিক করতে হতে পারে |
| `Rocket.obj` (5.8 MB, 27k verts) | `rocket.glb` (477 KB, decimate 0.25) | স্পেস রকেট (nose, fins, engine nozzle) | Horizontal শুয়ে আছে — display-এর জন্য pitch, vehicle হিসেবে forward-ই ঠিক |

⚠️ তিনটারই MTL ফাইল ছিল না, তাই material রঙ সীমিত (Rocket-এ একটাই
material)। Decimate-এর পরেও imported mesh non-manifold warning
আসে — গেমের loader-এ normalize করে চালানো যাবে, কিন্তু integration
সময়ে render দিয়ে যাচাই বাধ্যতামূলক।

