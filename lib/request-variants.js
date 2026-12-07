import { fetchProductVariants } from './shopify'

// Избор на вариант (цвят, размер…) при заявка за продукт.
//
// Каталогът пази само варианта по подразбиране (първия в Shopify). За продукт с
// няколко варианта инфлуенсърът избира кой иска, а админът може да го смени при
// създаване на поръчката. Наличността идва от Shopify в момента на заявката.

// Вариантите на продуктите от Shopify: { [productId]: [вариант, …] }.
// Не хвърля — при проблем с Shopify връща null и заявките работят както преди
// (с варианта по подразбиране от каталога).
export async function loadProductVariants(productIds) {
  try {
    return await fetchProductVariants(productIds)
  } catch (err) {
    console.error('Product variants lookup failed:', err.message)
    return null
  }
}

// Има ли изобщо избор — продукт с повече от един вариант
export const hasVariantChoice = (variants) => Array.isArray(variants) && variants.length > 1

// Ще приеме ли Shopify поръчка за толкова бройки от варианта.
// Пакетите (bundle) влизат в поръчката по компоненти и Shopify проверява тях,
// затова тук не ги спираме.
export function variantCanFill(v, qty = 1) {
  if (!v) return false
  if (v.isBundle || !v.tracked || v.policy === 'CONTINUE' || v.available === null) return true
  return v.available >= qty
}

// Име на продукта заедно с варианта: „Шейкър · Лилав“
export const withVariantTitle = (name, variantTitle) => (variantTitle ? `${name} · ${variantTitle}` : name)

// За инфлуенсъра — има/няма, без точни бройки
export const publicVariant = (v) => ({
  id:        v.id,
  title:     v.title,
  price:     v.price,
  can_order: variantCanFill(v, 1),
})

// За админа — с наличността (null = не се следи / пакет / продава се и на минус)
export const adminVariant = (v) => ({
  id:        v.id,
  title:     v.title,
  price:     v.price,
  can_order: variantCanFill(v, 1),
  available: v.tracked && !v.isBundle && v.policy !== 'CONTINUE' ? v.available : null,
})

// Кой вариант да влезе в поръчката за дадена заявка.
//   choice   — изборът на админа от формата (може да липсва)
//   variants — вариантите на продукта от Shopify (null/празно → Shopify не отговори)
// Връща { ok: true, variantId, title, price } или { ok: false, error }.
export function resolveRequestVariant(r, choice, variants) {
  const name   = r.product?.name || 'продукта'
  const stored = String(r.shopify_variant_id || '').trim()
  const wanted = String(choice || '').trim() || stored

  // Shopify не отговори → каквото е записано; ако поръчката не може да мине,
  // Shopify ще я откаже при създаването.
  if (!Array.isArray(variants) || variants.length === 0) {
    const variantId = wanted || String(r.product?.shopify_variant_id || '').trim()
    if (!variantId) {
      return { ok: false, error: `Продукт „${name}“ няма Shopify variant ID — пусни „🔄 Refresh from Shopify“ в каталога.` }
    }
    return { ok: true, variantId, title: variantId === stored ? (r.variant_title || '') : '', price: null }
  }

  let v = wanted ? variants.find(x => x.id === wanted) : null
  if (wanted && !v) {
    return { ok: false, error: `Избраният вариант на „${name}“ вече не съществува в Shopify. Избери друг.` }
  }
  if (!v) {
    if (variants.length > 1) return { ok: false, error: `Избери вариант за „${name}“.` }
    v = variants[0]
  }

  const qty = Number(r.quantity) || 1
  if (!variantCanFill(v, qty)) {
    return {
      ok: false,
      error: `Няма достатъчна наличност в Shopify за „${withVariantTitle(name, v.title)}“ `
        + `(налични: ${Math.max(0, v.available)}, нужни: ${qty}). Зареди наличност или избери друг вариант.`,
    }
  }
  return { ok: true, variantId: v.id, title: v.title, price: v.price }
}

// Грешка от Shopify при създаване на поръчка → разбираемо съобщение за админа
export function orderErrorMessage(err) {
  const raw = String(err?.message || err || '')
  if (/Unable to reserve inventory/i.test(raw)) {
    return 'Shopify отказа поръчката: няма достатъчна наличност за някой от продуктите в нея. '
      + 'Зареди наличност в Shopify или избери друг вариант.'
  }
  return `Shopify Order error: ${raw}`
}
