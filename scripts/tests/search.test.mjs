// search-results.html の検索ロジック（matchesProduct）のテスト
// 実行: node --test "scripts/tests/*.test.mjs"
//
// 本番は HTML ごと暗号化して配信するため、ロジックを外部 JS に切り出さず
// HTML 内のマーカー区間を取り出して評価している。
import { test } from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const HTML_PATH = path.join(__dirname, '..', '..', 'search-results.html')

async function loadSearchLogic() {
  const html = await readFile(HTML_PATH, 'utf8')
  // マーカー行の残り（注記）は読み飛ばし、次の行から END マーカーまでを取り出す
  const m = html.match(/\/\/ SEARCH-LOGIC-START[^\n]*\n([\s\S]*?)\/\/ SEARCH-LOGIC-END/)
  assert.ok(m, 'search-results.html に SEARCH-LOGIC-START / END のマーカーがありません')
  return new Function(m[1] + '\nreturn { matchesProduct, normalizeJan };')()
}

const supplement = {
  name: 'マルチビタミン〈30日分〉', badge: 'サプリメント', sub: '毎日の栄養補給に',
  cats: ['健康食品', 'サプリメント', 'ビタミン類'],
}
const tea = {
  name: '健康茶〈ブレンド〉', badge: '健康飲料', sub: '毎日飲みやすいブレンド茶',
  cats: ['健康食品', '健康飲料', '茶葉類'],
}
const detergent = {
  name: 'ボールタイプの衣料用洗剤', badge: '衣料用洗剤', sub: '洗濯機にポイっと入れるだけ',
  cats: ['日用品', '洗濯用洗剤・漂白剤'], jan: '4573674009793',
}

// ---- 商品データとトップページ（index.html）のカテゴリーの整合 ----

const INDEX_PATH = path.join(__dirname, '..', '..', 'index.html')

async function loadProducts() {
  const html = await readFile(HTML_PATH, 'utf8')
  const m = html.match(/const products = (\[[\s\S]*?\n {2}\]);/)
  assert.ok(m, 'search-results.html に products 配列が見つかりません')
  return new Function('PLACEHOLDER_IMG', 'return ' + m[1])('placeholder.png')
}

async function loadIndexCategories() {
  const html = await readFile(INDEX_PATH, 'utf8')
  const select = html.match(/<select id="searchCat"[\s\S]*?<\/select>/)
  assert.ok(select, 'index.html にカテゴリー検索のプルダウンがありません')
  const options = [...select[0].matchAll(/<option value="([^"]+)">/g)].map((m) => m[1])
  const grid = html.match(/<div class="category-grid">[\s\S]*?<\/section>/)
  const linkQueries = [...grid[0].matchAll(/href="search-results-24\.html\?q=([^"]+)"/g)].map((m) => m[1])
  return { options, linkQueries }
}

test('プルダウンは修正依頼の6つの大分類を表示順に持つ', async () => {
  const { options } = await loadIndexCategories()
  assert.deepEqual(options, ['医薬品', '衛生用品', '化粧品', '日用品', '健康食品', '食品'])
})

// index.html のカテゴリー一覧から { HP小分類名: [AJD中分類名, ...] } を取り出す
async function loadSubCategoryTree() {
  const html = await readFile(INDEX_PATH, 'utf8')
  const tree = {}
  for (const li of html.matchAll(/<li class="has-sub">([\s\S]*?)<\/ul>\s*<\/li>/g)) {
    const name = li[1].match(/<strong>([^<]+)<\/strong>/)[1]
    const subs = [...li[1].matchAll(/<ul class="sub-cats">[\s\S]*/g)][0][0]
    tree[name] = [...subs.matchAll(/q=([^"]+)"/g)].map((m) => m[1])
  }
  return tree
}

test('全カテゴリーの小分類に、中分類（AJD中分類）の一覧が付いている', async () => {
  const tree = await loadSubCategoryTree()
  const { linkQueries } = await loadIndexCategories()
  // 小分類のリンクは、プルダウンの大分類6つ以外で中分類一覧の中にないもの
  const html = await readFile(INDEX_PATH, 'utf8')
  const topLevelItems = [...html.matchAll(/<div class="category-card [^"]+">[\s\S]*?<\/h3>\s*<ul>([\s\S]*?)\n {8}<\/ul>/g)]
  assert.equal(topLevelItems.length, 6)
  for (const card of topLevelItems) {
    const plainItems = [...card[1].matchAll(/^ {10}<li>/gm)]
    assert.equal(plainItems.length, 0, '中分類の一覧が付いていない小分類があります')
  }
  assert.ok(Object.keys(tree).length >= 60, `小分類の数が足りません: ${Object.keys(tree).length}`)
  for (const [name, subs] of Object.entries(tree)) {
    assert.ok(subs.length > 0, `${name} に中分類がありません`)
    assert.ok(linkQueries.includes(name))
  }
})

test('全商品の中分類（AJD中分類）は、その小分類の中分類一覧に存在する', async () => {
  const products = await loadProducts()
  const tree = await loadSubCategoryTree()
  for (const p of products) {
    assert.ok(p.cats[2], `${p.name} に中分類がありません`)
    assert.ok(
      (tree[p.cats[1]] || []).includes(p.cats[2]),
      `${p.name} の中分類「${p.cats[2]}」が小分類「${p.cats[1]}」の一覧にありません`,
    )
  }
})

test('全商品の大分類はプルダウンの値、小分類はカテゴリー一覧のリンクに存在する', async () => {
  const products = await loadProducts()
  const { options, linkQueries } = await loadIndexCategories()
  for (const p of products) {
    assert.ok(options.includes(p.cats[0]), `${p.name} の大分類「${p.cats[0]}」がプルダウンにありません`)
    assert.ok(linkQueries.includes(p.cats[1]), `${p.name} の小分類「${p.cats[1]}」がカテゴリー一覧にありません`)
  }
})

test('条件なしは全件一致', async () => {
  const { matchesProduct } = await loadSearchLogic()
  assert.equal(matchesProduct(supplement, {}), true)
})

test('カテゴリーのみ: 大カテゴリーで絞り込む', async () => {
  const { matchesProduct } = await loadSearchLogic()
  assert.equal(matchesProduct(supplement, { cat: '健康食品' }), true)
  assert.equal(matchesProduct(detergent, { cat: '健康食品' }), false)
})

test('カテゴリーとキーワードは and 検索', async () => {
  const { matchesProduct } = await loadSearchLogic()
  assert.equal(matchesProduct(supplement, { cat: '健康食品', q: 'ビタミン' }), true)
  // キーワードは一致するがカテゴリーが違う
  assert.equal(matchesProduct(supplement, { cat: '日用雑貨', q: 'ビタミン' }), false)
  // カテゴリーは一致するがキーワードが違う
  assert.equal(matchesProduct(tea, { cat: '健康食品', q: 'ビタミン' }), false)
})

test('キーワードは中分類名・小分類名にも一致する', async () => {
  const { matchesProduct } = await loadSearchLogic()
  // 「茶葉類」は商品名・説明には無く、小分類名にだけある
  assert.equal(matchesProduct(tea, { q: '茶葉類' }), true)
  // 「漂白剤」は分類名「洗濯用洗剤・漂白剤」にだけある
  assert.equal(matchesProduct(detergent, { q: '漂白剤' }), true)
  assert.equal(matchesProduct(supplement, { q: '茶葉類' }), false)
})

test('キーワードは前後の空白を無視し、英字の大文字小文字を区別しない', async () => {
  const { matchesProduct } = await loadSearchLogic()
  const p = { name: 'Silky Smooth Treatment', badge: '', sub: '', cats: ['化粧品', 'ヘアケア'] }
  assert.equal(matchesProduct(p, { q: '  silky ' }), true)
})

test('JANコードは完全一致で検索し、ハイフン・空白は無視する', async () => {
  const { matchesProduct } = await loadSearchLogic()
  assert.equal(matchesProduct(detergent, { jan: '4573674009793' }), true)
  assert.equal(matchesProduct(detergent, { jan: '4573-6740-09793 ' }), true)
  // 部分一致はしない
  assert.equal(matchesProduct(detergent, { jan: '457367' }), false)
  // JAN 未登録の商品は一致しない
  assert.equal(matchesProduct(supplement, { jan: '4573674009793' }), false)
})

test('normalizeJan は数字以外を取り除く', async () => {
  const { normalizeJan } = await loadSearchLogic()
  assert.equal(normalizeJan(' 4573-6740 09793 '), '4573674009793')
  assert.equal(normalizeJan(''), '')
})
