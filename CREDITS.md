# CREDITS — 使用アセットとライセンス

この試作で使用した3Dアセットはすべて **CC0（Creative Commons Zero / パブリックドメイン）** です。
クレジット表記は不要ですが、出典を記録するために記載します。各パック同梱の License.txt でも CC0 を確認済みです。

## 街・車・自然（Kenney — https://kenney.nl）

すべて Kenney 公式サイトの各アセットページからダウンロード。ライセンス: **CC0**
http://creativecommons.org/publicdomain/zero/1.0/

| パック | バージョン | 出所 | 使用モデル |
|---|---|---|---|
| City Kit (Commercial) | 2.1 | https://kenney.nl/assets/city-kit-commercial | building-a〜f, building-skyscraper-a/c |
| City Kit (Suburban) | — | https://kenney.nl/assets/city-kit-suburban | building-type-a〜f（住宅）, driveway-short, fence-low, tree-large/small |
| City Kit (Roads) | — | https://kenney.nl/assets/city-kit-roads | road-straight, road-crossroad, road-crossing, tile-low, light-square/curved, traffic-light |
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

## ライブラリ

- Three.js r160（MIT License）— https://threejs.org/
  `vendor/` に three.module.js / GLTFLoader.js / BufferGeometryUtils.js を同梱（CDNが使えない環境でも動くようにするため）。

## 空・地面

- 空のグラデーションと草地の色はコード生成（Canvas / マテリアル色）で、外部アセットは使用していません。
