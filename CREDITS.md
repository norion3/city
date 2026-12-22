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
