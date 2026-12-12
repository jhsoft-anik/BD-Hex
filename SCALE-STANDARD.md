# BD Hex — Scale Standard (সব asset এই মাপে মাপা হবে)

সব মডেল integration-এর সময় এই standard অনুযায়ী normalize করা হবে।
Measured native sizes থেকে হিসাব করা (Kenney tile = 1 unit, KayKit
car = 0.94 unit, CityKit skyscraper = 2.88–5.50 unit, Men = 1.86 unit)।

## 1. মানুষ ও স্থাপত্যের ভিত্তি

| জিনিস | মাপ |
|---|---|
| মানুষের উচ্চতা | **1.75 m** (Men pack native 1.86 → loader-এ 1.75-এ normalize) |
| এক ফ্লোর (তলা) | **3.4 m** (10 তলা ≈ 34 m, 15 তলা ≈ 51 m) |
| দরজা | 2.2 m |
| গাড়ির লেন প্রস্থ | 3.5 m (দুই লেনের রাস্তা 7 m, highway 11 m) |
| ফুটপাত | 2 m (রাস্তার দুই ধারে) |
| Street lamp | 5 m | Traffic light | 4.5 m |
| Bus stop shelter | 2.6 m | Bench | 0.95 m |

## 2. Family অনুযায়ী scale factor

প্রতি family-র ভেতরের অনুপাত ঠিক রেখে পুরো family-কে এক factor-এ
স্কেল করা হয় (loader-এ per-asset target height/length দিয়ে)।

| Family | Native মাপ | Factor / target | ফলাফল |
|---|---|---|---|
| **Kenney road tiles** (317 GLB) | tile 1×1 unit | ×8 (tile = 8 m) | রাস্তা ~6 m, bridge-long 40 m, গাছ 7 m — grid pitch 8 m |
| **KayKit** (OBJ, convert করে) | car 0.94 unit, building 1.65–3.05 unit | ×4.7 | গাড়ি 4.4 m ✓, building A/B 7.8 m (2 তলা), C/D/G/H ~14 m (4 তলা), plot 9.4 m |
| **CityKit** (31 GLB) | sky 2.88–5.50, large 1.5–2.48, low 1.75–2.25, small 0.88–1.28 | per-type target height | Sky 38–52 m (11–15 তলা) 🏙, Large 15–22 m, Low 12–18 m, Small 7–10 m (2–3 তলা) |
| **CityPack** (8 building) | big 5.68, অন্যান্য 3.47–4.08 | per-type target | Big 12.5 m (4 তলা), বাকি 7.5–9 m (2–3 তলা দোকান/বাড়ি) |
| **MegaKit / UltNature trees** | tree 7–15 unit | loader height-normalize | গাছ 6–9 m, bush 1.3 m, rock 1.2–1.7 m |
| **Men / Animals** | native ~1.86 m (man) | height-normalize | মানুষ 1.75 m, গরু 1.55 m, ঘোড়া 2.0 m, কুকুর 0.45 m |

## 3. যানবাহনের standard দৈর্ঘ্য

| যান | দৈর্ঘ্য | | যান | দৈর্ঘ্য |
|---|---|---|---|---|
| Rickshaw | 2.5 m | | Bus | 9.5 m |
| CNG | 2.8 m | | Truck | 7.5 m |
| Motorbike | 2.2 m | | Train car | 12 m |
| Bicycle | 1.8 m | | Ship | 30 m (stylized) |
| Car / sedan | 4.4 m | | ছোট প্লেন | 7 m |
| SUV / Jeep | 4.5–4.6 m | | Airliner | 35 m |
| Pickup | 5.2 m | | Spaceship | 6.5 m |

## 4. শহর বানানোর grid (City-first milestone)

- City block grid pitch: **16 m** (Kenney tile ×2) — KayKit plot
  9.4 m এই grid-এ বসবে, মাঝখানে উঠান/ফুটপাতের জায়গা থাকবে
- Tower cluster (CityKit skyscraper): কেন্দ্রে, footprint ~11–13 m
- রাস্তা: Kenney tile দিয়ে grid — straight/corner/junction/crossing
  tile বসিয়ে, tile edge-এ মেলানো (8 m-এর গুণিতক হিসাব)
- মানুষের সাথে তুলনা যাচাই: 15-তলা tower (51 m) ≈ মানুষের 29 গুণ
  উচ্চতা — পাশাপাশি দাঁড় করালে ঠিক মনে হবে কিনা integration-এর
  সময় render করে যাচাই বাধ্যতামূলক

## 5. যাচাই পদ্ধতি (প্রতি asset integration-এ)

1. Native bounds মাপা (python GLB/OBJ parser)
2. Family factor বা per-type target ঠিক করা (এই file অনুযায়ী)
3. Human-scale reference-এর সাথে পাশাপাশি render করে দেখা
4. Loader-এ normalize করে footprint collider বসানো
