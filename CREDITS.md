# CREDITS — 使用アセットとライセンス

この試作で使用した3Dアセットは、Vinish.Dev の小物（CC BY 4.0）を除き、すべて **CC0（Creative Commons Zero / パブリックドメイン）** です。
各パック同梱の License.txt でもライセンスを確認済みです。

## 街・車・自然（Kenney — https://kenney.nl）

すべて Kenney 公式サイトの各アセットページからダウンロード。ライセンス: **CC0**
http://creativecommons.org/publicdomain/zero/1.0/

| パック | バージョン | 出所 | 使用モデル |
|---|---|---|---|
| City Kit (Commercial) | 2.1 | https://kenney.nl/assets/city-kit-commercial | building-a〜f, building-skyscraper-a/c |
| City Kit (Suburban) | — | https://kenney.nl/assets/city-kit-suburban | building-type-a〜f（住宅）, driveway-short, fence-low, tree-large/small |
| City Kit (Roads) | — | https://kenney.nl/assets/city-kit-roads | road-straight, road-crossroad, road-crossing, tile-low, light-square/curved, traffic-light |
| City Kit (Industrial) | — | https://kenney.nl/assets/city-kit-industrial | building-a〜j, building-k/l/m/n/q/r（工業ビル）, chimney-medium/large, detail-tank |
| Retro Urban Kit | — | https://kenney.nl/assets/retro-urban-kit | detail-dumpster（開/閉）, truck（灰カーゴ/緑）, detail-bench, tree-park-large（※現在は予備素材として同梱） |
| Nature Kit | — | https://kenney.nl/assets/nature-kit | tree_default, tree_detailed |
| Car Kit | — | https://kenney.nl/assets/car-kit | sedan, taxi, suv, van, hatchback-sports, police, delivery |

Kenney のモデルは共有テクスチャ `Textures/colormap.png` を参照するため、各アセットフォルダに同梱しています。

## 効果音（Kenney — https://kenney.nl）ライセンス: **CC0**

| パック | 出所 | 使用ファイル |
|---|---|---|
| Impact Sounds | https://kenney.nl/assets/impact-sounds | impactSoft_heavy_000.ogg → `assets/audio/drop-soft-0.ogg`、impactSoft_heavy_001.ogg → `assets/audio/drop-soft-1.ogg`（落下音。Base64 テキスト `.b64` として同梱し実行時に復元） |
| Interface Sounds | https://kenney.nl/assets/interface-sounds | drop_002.ogg → `assets/audio/drop-pop-0.ogg`、drop_003.ogg → `assets/audio/drop-pop-1.ogg`（v12 で落下音の本体に採用） |

- v11 で落下音に採用。入手経路: kenney.nl の直接ダウンロードがこの環境から
  取得できなかったため、同 CC0 パックを再配布している GitHub ミラー
  (Barty-Bart/motion-graphics) から取得し、パックのライセンス (CC0) を
  アセットページで確認済み。
- v12: Interface Sounds を追加。重低音単体 (重心 ~95Hz) が「低すぎる」
  との実機指摘を受け、候補 (Impact Sounds soft medium ~100Hz、OGA の
  bubble/slime 系 1750〜4400Hz 等) を実測比較し、中音域の drop_002/
  drop_003 (重心 780/715Hz) を本体に、Impact Sounds の heavy は重さの
  層として併用する2層構成にした。入手経路: Kenney 全パックの CC0 を
  検証して再配布する GitHub インデックス (Mcamento8/open-game-sfx-index)
  経由で取得し、パックのライセンス (CC0) は kenney.nl のアセット
  ページで確認済み。

## 人物（KayKit — Kay Lousberg）

| パック | 出所 | ライセンス | 使用モデル |
|---|---|---|---|
| KayKit Adventurers Character Pack 1.0 | https://github.com/KayKit-Game-Assets/KayKit-Character-Pack-Adventures-1.0 （公式GitHub） / https://kaylousberg.itch.io/kaykit-adventurers | **CC0**（パック同梱 LICENSE.txt で確認） | Rogue（`assets/character/person.glb`） |

- person.glb は元の Rogue.glb（約3.6MB・76アニメーション）から、この試作で使う
  `Idle` / `Walking_A` / `Running_A` の3クリップだけを残して再構築したもの（約460KB）。
  加工ツール: `tools/strip_glb.py`（自作）。
- 武器（Knife / Crossbow / Throwable）は実行時に非表示にしています。

## 街の小物・歩行者（Kayque — itch.io）ライセンス: **CC0**

| パック | 出所 | 使用モデル |
|---|---|---|
| Street Props | https://kayque-games.itch.io/ | mailbox, park_bench, fire_hydrant, phone_booth, bus_shelter, street_trash_bin, wheeled_trash_container, traffic_cone（大/小）, parking_meter, shopping_cart, bike_rack, bollard, octagonal_stop_sign, concrete_planter, potted_plant, trimmed_hedge, bush, magazine_stand, popcorn_cart, telegraph_pole, information_totem, market_crate_fruit, white_picket_fence, ceramic_pot, sapling_leafy, palm_tree_small, fern_large, broadleaf_clump, flowering_bush, warning_sign（`assets/props/`） |
| Low Poly Characters | https://kayque-games.itch.io/ | 歩行アニメ（andar）付き人物（`assets/people/`）。v5 で crowd 系6体（suit / woman-pink / woman-purple / oldwoman / beard / worker）を追加し歩行者を13種に |

## 公園・遊具（3dassets.dev — City Park and Playground）ライセンス: **CC0**

出所: https://3dassets.dev/
使用モデル: ブランコ×2, 滑り台, シーソー, 回転遊具, 雲梯, クライミングフレーム, ロープクライマー, スプリング遊具×2, 砂場, プレイタワー, 公園ベンチ, ピクニックテーブル, 街灯, キオスク, 水飲み場, 花壇, 生け垣, 低木, 公園樹木×2, 池の縁, パーゴラ, 掲示板, ゴミ箱, 犬用ゴミ箱, サイクルラック, ボラード, 安全マット（青/マルチ）, 園路タイル, バンドスタンド（`assets/park/`）

## 街小物ミニ（agentonair — itch.io）ライセンス: **CC0**

使用モデル: 赤電話ボックス, 新聞ボックス, バス停標識, ジャージーバリア, 土のう, 駐車標識, 赤ポスト, 黒金属ベンチ（`assets/props/ao-*.glb`）

## 雨の街キット・町の人（Left It Running — itch.io）ライセンス: **CC0**

| パック | 使用モデル |
|---|---|
| Low-Poly Rainy Night Town Kit | Corner_Cafe（カフェ）, Bookshop（本屋）, Tall_Townhouse, Cafe_Table_Set, Noodle_Cart（屋台）, Cat（猫）, Moped（原付）, Bicycle（自転車）, Street_Tree, Post_Box, Newspaper_Stand（`assets/town/`） |
| Low Poly Animated Townsfolk（無料スターター） | Kid（風船を持った子、Walkアニメ付き、`assets/people/kid.glb`） |

## 小物（Vinish.Dev — itch.io）ライセンス: **CC BY 4.0**

**Credit: "Vending Machine / Litter Bin / Dumpster / Wheelie Bin / Parking Meter / Food Cart / Street Bollard / Kick Scooter" by Vinish.Dev (https://vinishg.itch.io/) — Licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)**

使用モデル: 自動販売機, litter bin, dumpster, wheelie bin, parking meter, food cart, street bollard, kick scooter（`assets/vinish/`）

## ライブラリ

- Three.js r160（MIT License）— https://threejs.org/
  `vendor/` に three.module.js / GLTFLoader.js / BufferGeometryUtils.js を同梱（CDNが使えない環境でも動くようにするため）。

## 空・地面・池の水面

- 空のグラデーションと草地の色はコード生成（Canvas / マテリアル色）で、外部アセットは使用していません。
- 公園の池の水面はコード生成の円盤メッシュ（マテリアル色）です。縁には 3dassets.dev の pond-edge を使用しています。

## v5 追加アセット（2026-12-22、マップ拡張）

| パック | 出所 | ライセンス | 使用モデル |
|---|---|---|---|
| AgentOnAir City Pack | https://agentonair.itch.io/ （パック内 LICENSE.txt） | **CC0** | City_48_Skyscraper（`assets/buildings/ao-sky.glb`）, City_45_Apartment（`ao-apt.glb`）, City_44_House（`assets/houses/ao-house.glb`）, City_47_GasStation（`assets/town/ao-gas.glb`） |
| Gobkit Free Animals | https://gobkit.com/ （公式無料配布） | **CC0** | Corgi / Chihuahua / Fox / Duck / Pigeon / Chick（`assets/animals/`、walk/idle アニメ付き） |

### Vinish.Dev（CC BY 4.0）追加分

**Credit: "Apartment Block 01 / Apartment Block 02" by Vinish.Dev (https://vinish.dev) — Licensed under CC BY 4.0 (https://creativecommons.org/licenses/by/4.0/)**

- `assets/buildings/vin-apt-01.glb`（高さ23.2m）/ `vin-apt-02.glb`（高さ20.0m）: 店舗付き集合住宅。ダウンタウンの高層バリエーションとして使用。

## v6 追加アセット（2026-12-22、ダウンロード済み素材パック取り込み）

ユーザー許可のもと、事前にダウンロード済みの4リポジトリから取り込みました。
**全パックとも同梱ライセンスファイルで CC0 を再確認済み**で、クレジット必須のものはありません（任意クレジットとして出典を記載します）。

| パック | 出所 | ライセンス | 使用モデル |
|---|---|---|---|
| Kenney 各キット（tge-assets ミラー経由） | https://github.com/Hidencod/TinyGameEngine のモデルライブラリ（Kenney 公式モデルのテクスチャ埋め込み変換版。同リポジトリ LICENSE で「変換した派生ファイルも CC0」と明記） | **CC0**（原作者: Kenney — https://kenney.nl） | City Kit (Commercial): building-skyscraper-b/d/e, building-g/h/l/m（`assets/buildings/`）／ City Kit (Suburban): building-type-g/j/k/n/r/u（`assets/houses/`）／ Cube Pets: animal-cat（猫）, animal-dog（犬）（`assets/animals/`、walk/idle アニメ付き） |
| kit-cidade-lowpoly | https://github.com/kayquer/kit-cidade-lowpoly （作者: Kayque） | **CC0**（リポジトリ同梱 LICENSE で確認） | mercado（スーパーマーケット）, shopping（ショッピング棟）, restaurante, loja_esquina（`assets/town/`）／ predio_alto, predio_apartamentos, hotel, predio_misto（`assets/buildings/kc-*.glb`）／ casa_sobrado, casa_terraco, casas_geminadas（`assets/houses/kc-*.glb`）／ v11 追加: casa_media, casa_simples_b, casa_simples_c, casa_sotao, casa_madeira_sul（`assets/houses/kc-casa-*.glb`、住宅バリエーション）※ mercado は v11 でちらつきのため使用停止（ファイルは残置） |
| retro-town-buildings-low-poly-3d | https://github.com/kayquer/retro-town-buildings-low-poly-3d （作者: Kayque） | **CC0**（リポジトリ同梱 LICENSE で確認） | downtown_highrise_building（`assets/buildings/rt-highrise.glb`）, downtown_office_building（`rt-office.glb`） |

- KayKit City Builder Bits 1.0（Kay Lousberg、**CC0**、同梱 LICENSE.txt で確認）もライセンス再確認を行いましたが、.gltf 分割ファイル形式で、優先モデルが他パックで揃ったため今回は取り込んでいません。
- kit-cidade / retro-town のモデルは頂点カラーまたはテクスチャ埋め込み済みで自己完結しており、既存の `tools/embed_and_b64.mjs` 方式で .b64 化しています。

## v6 追加分（働く車・ランドマーク、2026-12-22）

出典: **AgentOnAir City pack**（ローカル在庫 `city-assets-extra/agentonair-city-49`、
同梱 LICENSE.txt で **CC0 1.0** を確認。既存の ao-sky / ao-apt / ao-house /
ao-gas と同一作者・同一パック）。

| ゲーム内ファイル | 元モデル | 用途 |
|---|---|---|
| assets/cars/ambulance.glb | City_05_Ambulance | 救急車（交通に混行） |
| assets/cars/fire-truck.glb | City_06_FireTruck | 消防車（交通に混行） |
| assets/cars/bus.glb | City_07_Bus | 路線バス（交通に混行） |
| assets/cars/school-bus.glb | City_08_SchoolBus | スクールバス（交通に混行） |
| assets/cars/icecream-truck.glb | City_18_IceCreamTruck | アイスクリーム車（交通に混行） |
| assets/cars/garbage-truck.glb | City_12_GarbageTruck | ゴミ収集車（工業地帯に駐車） |
| assets/buildings/ao-tower.glb | City_48_Skyscraper | ランドマークタワー（ダウンタウン中心、72m） |

いずれもテクスチャ埋め込みの自己完結 GLB 化し、.b64 形式で格納。
原点がモデル中心にあるため、取り込み時に子要素を接地位置へずらしてある。

## v6 追加分（施設アンカー、2026-12-22）

出典: **kayquer/kit-cidade-lowpoly**（207モデル版を再取得し、同梱 LICENSE で
**CC0 1.0** を再確認）と **kayquer/kit-predios-brasil-lowpoly**（同梱 LICENSE で
**CC0 1.0** を確認）。いずれもクレジット必須ではありません。

| ゲーム内ファイル | 元モデル | 用途・配置 |
|---|---|---|
| assets/buildings/kc-hospital.glb | kit-cidade publicos/hospital | 病院（商業区画 C の中心） |
| assets/buildings/kc-school.glb | kit-cidade publicos/escola | 学校（住宅地 R、公園2の近く） |
| assets/buildings/kc-fire-station.glb | kit-cidade publicos/bombeiros | 消防署（商業区画 C） |
| assets/buildings/kc-police.glb | kit-cidade publicos/policia | 警察署（商業区画 C） |
| assets/buildings/kc-parque.glb | kit-cidade lazer/parque_diversoes | 遊園地（S 区画1ブロック全体）※v7 で下記の分割モデルに置き換え（原典モデルは未使用として残置） |
| assets/buildings/parque-base.glb / parque-pq*.glb | kc-parque.glb の分割派生（tools/split-parque で地面ベース＋アトラクション13個に分割） | 遊園地（地面ベースは静的、アトラクションは個別に吸い込み可能） |
| assets/buildings/kc-cinema.glb | kit-predios comercial/cinema_artdeco | 映画館（商業区画 C の中心） |

※ v7 形状修正: kc-misto.glb と kc-mercado.glb は屋上面に同一高さ・同一範囲の
重複ポリゴン（別マテリアルの上面が重なり z-fighting でノイズ化）があり、
tools/fix-dup-roof.mjs で隠れる側の重複三角形（各2枚）を除去した。
見た目の色・形は変えていない。

## v16 追加アセット（2026-12-24、マップ拡張・増員）

全て無料・CC0（クレジット不要）。購入した素材はありません。

| パック | 出所 | ライセンス | 使用モデル |
|---|---|---|---|
| Gobkit Free Animals | https://gobkit.com/ （公式無料配布） | **CC0** | Dingo / Squirrel / Hare / Goose（`assets/animals/`、walk/idle アニメ付き。新種として追加） |
| Kayque Low Poly Characters | itch.io（Kayque） | **CC0** | crowd から marshal_man_orange_vest（`assets/people/kq-marshal.glb`）を追加。歩行クリップ `andar`。なお woman_pink_tshirt / man_navy_suit_tie / old_woman_headscarf は既存の kq-woman-pink / kq-suit / kq-oldwoman とバイト単位で同一だったため不採用（重複アセットを持たない） |
| kit-predios-lowpoly | https://github.com/kayquer/kit-predios-lowpoly （作者: Kayque、同梱 LICENSE で確認） | **CC0** | torre_alta（`assets/buildings/mega-torre.glb`）。単独区画の超高層として拡大配置 |
| kit-cidade-lowpoly | https://github.com/kayquer/kit-cidade-lowpoly （作者: Kayque） | **CC0** | predio_alto（`assets/buildings/kc-predio-alto.glb`）。タワーバリエーション追加 |
| Kenney City Kit Industrial | https://kenney.nl （テクスチャ埋め込み変換版） | **CC0** | building-o / p / s / t（`assets/industrial/`）。工業区バリエーション追加 |

- AgentOnAir City_48_Skyscraper は既存の `ao-sky.glb` と同一ファイルであり、v6 キュレーションで「質感が街に合わない」として配置から外された経緯があるため、v16 でも採用しません。

## v18 追加アセット（2026-12-24、素材ミックス統合）

全て無料・CC0（クレジット不要）。購入した素材はありません。

| パック | 出所 | ライセンス | 使用モデル |
|---|---|---|---|
| KayKit City Builder Bits | https://kaykit.itch.io/kaykit-city-builder-bits （KayKit） | **CC0** | 建物 A〜H（土台なし/土台付き、`assets/buildings/kk-building-*`）、車5種（`assets/cars/kk-car-*`）、街灯・消火栓・ダンプスター・ベンチ・茂み・箱・ゴミ箱（`assets/props/kk-*`）。分割 glTF を自己完結 GLB へ変換して取り込み。給水塔は配置場所の都合で未使用 |
| Seahill Buildings | https://seehiong.itch.io/seahill-buildings （Seahill Studio、同梱 LICENSE.txt で確認） | **CC0** | european の house（age3/4/5）・market・temple・town_center・watch_tower・wall・wall_gate・wall_post（`assets/buildings/sh-*`）。歴史地区1ブロックに倍率2で配置 |
| Japanese Town Models Vol.2 | https://haruka-apps.itch.io/japanese-town-models-vol2-cc0 （haruka_apps、同梱 LICENSE で確認） | **CC0** | house_small / house_traditional（`assets/houses/hj-*`）。元の三角形数（約2万/棟）が重いため gltf-transform + meshoptimizer で間引きしてから取り込み（house_small 19,668→6,262 / house_traditional 19,800→10,678 三角形。目標の2,000には届かず、区画を2棟に絞って採用）。convenience_store / koban / shrine は間引き後も重く（4万三角形級・容量大）不採用 |

## v40 追加アセット（2026-12-30、緊急車両）

全て無料・CC0（クレジット不要）。購入した素材はありません。

| パック | 出所 | ライセンス | 使用モデル |
|---|---|---|---|
| kit-cidade-lowpoly | https://github.com/kayquer/kit-cidade-lowpoly （作者: Kayque、同梱 LICENSE で確認） | **CC0** | veiculos/ambulancia（`assets/cars/kc-ambulance.glb`、救急車）、veiculos/caminhao_bombeiros（`assets/cars/kc-firetruck.glb`、消防車）。いずれもテクスチャなし・自己完結 GLB のため .b64 化のみで取り込み。交通に混行し、パトカー（Kenney）と合わせて緊急車両として巡航速度 1.5 倍 |

※ v33 で全削除した AgentOnAir の救急車・消防車（City_05/06）は、シリーズ
撤去のユーザー判断を尊重して再採用していない。

## v57 追加アセット（2027-01-01、港・倉庫大区画）

全て無料・CC0（クレジット不要）。購入した素材はありません。
いずれもテクスチャなし・自己完結 GLB のため .b64 化のみで取り込み。

| パック | 出所 | ライセンス | 使用モデル |
|---|---|---|---|
| kit-predios-brasil-lowpoly | https://github.com/kayquer/kit-predios-brasil-lowpoly （作者: Kayque、同梱 LICENSE で **CC0 1.0** を確認。mega-torre と同じパック） | **CC0** | industrial/armazem_porto（`assets/buildings/kp-armazem.glb`、港湾倉庫）、industrial/galpao_comprido（`kp-galpao-l.glb`、長尺倉庫）、industrial/galpao_carga（`kp-galpao-c.glb`、荷役デポ）、industrial/silo_industria（`kp-silo.glb`、サイロ）、carga/conteiner_a・b・c（`assets/props/kp-cont-a/b/c.glb`、コンテナ 橙/青/緑）、carga/tanque_grande（`assets/props/kp-tanque-g.glb`、白タンク2基+土台） |
| kit-cidade-lowpoly | https://github.com/kayquer/kit-cidade-lowpoly （作者: Kayque、同梱 LICENSE で確認） | **CC0** | industrial/galpao（`assets/buildings/kc-galpao.glb`、青屋根倉庫）、industrial/galpao_chapa（`kc-galpao-chapa.glb`、板金倉庫） |

※ ガントリークレーン（`kpCrane`）と東の水面の貨物船は GLB ではなく
town-build.js 内の手続き生成（Box の組み合わせ）のため、素材クレジット
の対象外。
