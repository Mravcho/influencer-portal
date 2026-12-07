'use client'
import { useEffect, useState } from 'react'
import OfficePicker, { isOfficeLabel } from './OfficePicker'

const EMPTY_SHIPPING = { method: '', recipient: '', phone: '', location: '' }

export default function ProductRequestsWidget({ viewId } = {}) {
  // Когато админ гледа профил на инфлуенсър (?viewId=<id>) — заявяваме от негово име
  const qs = viewId ? `?viewId=${encodeURIComponent(viewId)}` : ''
  const [products, setProducts]                 = useState([])
  const [freeLocked, setFreeLocked]             = useState(null) // { daysRemaining, fromName }
  const [freeGate, setFreeGate]                 = useState(null) // { eligible, is_first, orders_count, clicks_count, click_threshold }
  const [shippingDefaults, setShippingDefaults] = useState(EMPTY_SHIPPING)
  const [loading, setLoading]                   = useState(true)
  const [selected, setSelected]                 = useState(null) // { product, qty, shipping }
  const [submitting, setSubmitting]             = useState(false)
  const [msg, setMsg]                           = useState({ type: '', text: '' })
  const [canRequest, setCanRequest]             = useState(true)
  // Акаунт без безплатни продукти (админ toggle) — заявява само с отстъпка
  const [freeDisabled, setFreeDisabled]         = useState(false)
  // Акаунт с „Винаги безплатни продукти“ (админ toggle) — всяка бройка е безплатна
  const [alwaysFree, setAlwaysFree]             = useState(false)
  // Плащане с изкараната комисионна: { supported, available }
  const [commissionPay, setCommissionPay]       = useState({ supported: false, available: 0 })

  const load = async () => {
    setLoading(true)
    const res = await fetch(`/api/dashboard/request-products${qs}`, { cache: 'no-store' })
    if (res.ok) {
      const data = await res.json()
      setCanRequest(data.can_request !== false)
      setFreeDisabled(!!data.free_disabled)
      setAlwaysFree(!!data.always_free)
      setProducts(data.products || [])
      setFreeGate(data.free_gate || null)
      setCommissionPay(data.commission_payment || { supported: false, available: 0 })
      setShippingDefaults({ ...EMPTY_SHIPPING, ...(data.shipping_defaults || {}) })
      if (data.free_locked_until) {
        setFreeLocked({
          daysRemaining: data.free_days_remaining,
          fromName:      data.free_locked_from_name,
        })
      } else {
        setFreeLocked(null)
      }
    }
    setLoading(false)
  }

  useEffect(() => { load() }, [])

  const openRequest = (product) => {
    // Вариантът (цвят, размер…) се избира изрично; ако само един е наличен — той
    const orderable = (product.variants || []).filter(v => v.can_order)
    const variantId = orderable.length === 1 ? orderable[0].id : ''
    setSelected({ product, qty: 1, variantId, shipping: { ...shippingDefaults }, payment: 'self' })
    setMsg({})
  }

  const closeRequest = () => setSelected(null)

  const submit = async (paymentMethod = 'self') => {
    if (!selected) return
    setSubmitting(true)
    setMsg({})
    const res = await fetch(`/api/dashboard/request-products${qs}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        product_id: selected.product.id,
        quantity:   selected.qty,
        variant_id: selected.variantId || undefined,
        shipping:   selected.shipping,
        payment_method: paymentMethod,
      }),
    })
    const data = await res.json()
    setSubmitting(false)
    if (!res.ok) { setMsg({ type: 'error', text: data.error }); return }
    setMsg({ type: 'success', text: 'Заявката е изпратена. Скоро ще получиш потвърждение.' })
    setTimeout(() => { closeRequest(); load() }, 1400)
  }

  if (loading) return null
  // Акаунтът няма право да заявява продукти (админ toggle) → не показваме widget-а
  if (!canRequest) return null

  // Втори+ безплатен продукт е заключен, докато няма поръчка или достатъчно клика
  const gateBlocked = !freeDisabled && !!(freeGate && !freeGate.eligible)

  return (
    <>
      <div className="card" style={{ marginBottom: '1rem' }}>
        <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 14 }}>
          🎁 Заяви продукт
        </div>

        {/* Акаунт с винаги безплатни продукти */}
        {alwaysFree && (
          <div style={{
            background: '#dcfce7', border: '1px solid #86efac', borderRadius: 10,
            padding: '10px 14px', marginBottom: 14, fontSize: 13, color: '#166534',
          }}>
            🎁 Продуктите са безплатни за теб — заявявай каквото ти трябва.
          </div>
        )}

        {/* Акаунт без безплатни продукти */}
        {freeDisabled && (
          <div style={{
            background: 'var(--bg)', border: '1px solid var(--border)', borderRadius: 10,
            padding: '10px 14px', marginBottom: 14, fontSize: 13, color: 'var(--muted)',
          }}>
            🏷 Може да поръчаш продуктите с отстъпка от каталожната цена.
          </div>
        )}

        {/* Глобален free lockout банер */}
        {freeLocked && (
          <div style={{
            background: '#fef3c7', border: '1px solid #fcd34d', borderRadius: 10,
            padding: '10px 14px', marginBottom: 14, fontSize: 13, color: '#78350f',
          }}>
            ⏳ Безплатната заявка е заключена още <strong>{freeLocked.daysRemaining} дни</strong>
            {freeLocked.fromName && <> (от „{freeLocked.fromName}")</>}.
            Може да поръчваш с -% отстъпка по всяко време.
          </div>
        )}

        {/* Гейт: втори безплатен продукт изисква поръчка или трафик */}
        {gateBlocked && !freeLocked && (
          <div style={{
            background: '#eef2ff', border: '1px solid #c7d2fe', borderRadius: 10,
            padding: '10px 14px', marginBottom: 14, fontSize: 13, color: '#3730a3',
          }}>
            🔒 Вторият безплатен продукт се отключва при <strong>поне 1 поръчка</strong> или{' '}
            <strong>{freeGate.click_threshold} клика</strong> на твоя линк.
            Засега имаш <strong>{freeGate.clicks_count}/{freeGate.click_threshold} клика</strong>.
            Дотогава може да поръчаш продукт с -% отстъпка.
          </div>
        )}

        {products.length === 0 && (
          <p style={{ color: 'var(--muted)', fontSize: 13, padding: '8px 0 4px' }}>
            В момента няма достъпни продукти за заявка. Свържи се с админ ако очакваш да виждаш такива.
          </p>
        )}

        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: 12 }}>
          {products.map(p => {
            // Продукт с варианти, от които нито един не е наличен в магазина
            const soldOut = !!p.variants && !p.variants.some(v => v.can_order)
            return (
            <div key={p.id} style={{
              background: 'var(--bg)', borderRadius: 12, padding: 12,
              display: 'flex', flexDirection: 'column', gap: 8,
            }}>
              {p.image_url ? (
                <img src={p.image_url} alt={p.name} style={{
                  width: '100%', aspectRatio: '1 / 1', borderRadius: 8,
                  objectFit: 'cover', background: '#fff',
                }} />
              ) : (
                <div style={{
                  width: '100%', aspectRatio: '1 / 1', borderRadius: 8,
                  background: '#fff', display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 32,
                }}>📦</div>
              )}
              <div style={{ fontWeight: 600, fontSize: 13, lineHeight: 1.3 }}>{p.name}</div>
              {alwaysFree ? (
                <div style={{ fontSize: 11, color: '#166534', fontWeight: 600 }}>Безплатно</div>
              ) : (
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                  {p.free_quantity > 0 && !freeLocked && !gateBlocked && !freeDisabled && (
                    <>{p.free_quantity} бр. безпл. · </>
                  )}
                  {freeDisabled ? <>Отстъпка: -{p.paid_discount_pct}%</> : <>над безпл.: -{p.paid_discount_pct}%</>}
                </div>
              )}
              {!freeDisabled && !alwaysFree && (
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                  Заключва безпл. за {p.request_interval_days}д
                </div>
              )}
              {p.variants && (
                <div style={{ fontSize: 11, color: 'var(--muted)' }}>
                  Варианти: {p.variants.map(v => v.title).join(', ')}
                </div>
              )}
              <button className="btn btn-sm btn-primary" onClick={() => openRequest(p)} disabled={soldOut}>
                {soldOut ? 'Изчерпан' : 'Заяви'}
              </button>
            </div>
            )
          })}
        </div>
      </div>

      {/* Modal за избор на количество */}
      {selected && (
        <RequestModal
          product={selected.product}
          qty={selected.qty}
          setQty={q => setSelected(s => ({ ...s, qty: q }))}
          variantId={selected.variantId}
          setVariantId={id => setSelected(s => ({ ...s, variantId: id }))}
          alwaysFree={alwaysFree}
          shipping={selected.shipping}
          setShipping={patch => setSelected(s => ({ ...s, shipping: { ...s.shipping, ...patch } }))}
          onClose={closeRequest}
          onSubmit={submit}
          submitting={submitting}
          msg={msg}
          freeLocked={freeLocked}
          gateBlocked={gateBlocked}
          freeDisabled={freeDisabled}
          freeGate={freeGate}
          payment={selected.payment}
          setPayment={v => setSelected(s => ({ ...s, payment: v }))}
          commissionPay={commissionPay}
        />
      )}
    </>
  )
}

const SHIPPING_OPTIONS = [
  { value: 'econt_office',  label: '📦 Еконт офис / автомат' },
  { value: 'speedy_office', label: '🚚 Спиди офис / автомат' },
  { value: 'boxnow',        label: '📮 BoxNow' },
  { value: 'address',       label: '🏠 Адрес' },
]

const LOCATION_PLACEHOLDER = {
  econt_office:  'Търси: град, квартал или адрес (напр. София Надежда)',
  speedy_office: 'Търси: град, квартал или адрес (напр. София Борово)',
  boxnow:        'Търси: град, квартал или адрес (напр. Пловдив Тракия)',
  address:       'Град, пощенски код, кв., улица, №, ап. (напр. София 1715, Младост 4, бл. 471)',
}

function RequestModal({ product, qty, setQty, variantId, setVariantId, alwaysFree, shipping, setShipping, onClose, onSubmit, submitting, msg, freeLocked, gateBlocked, freeDisabled, freeGate, payment, setPayment, commissionPay }) {
  // Вариант (цвят, размер…) — само за продукти с повече от един
  const variants  = product.variants || []
  const variant   = variants.find(v => v.id === variantId) || null
  // Каталожната цена е на избрания вариант (може да се различава между вариантите)
  const basePrice = Number(variant ? variant.price : product.price)
  const freeBlocked = !!freeLocked || !!gateBlocked || !!freeDisabled
  // „Винаги безплатни продукти“ → цялото количество е безплатно
  const freeQty   = alwaysFree ? qty : (freeBlocked ? 0 : Math.min(qty, product.free_quantity))
  const paidQty   = qty - freeQty
  const unitPaid  = basePrice * (1 - Number(product.paid_discount_pct) / 100)
  const paidTotal = Math.round(paidQty * unitPaid * 100) / 100
  // Комисионната покрива колкото има; остатъкът се плаща при получаване
  const available        = Math.max(0, Number(commissionPay?.available) || 0)
  const canUseCommission = commissionPay?.supported && paidTotal > 0 && available > 0.005
    && (commissionPay.partial || available >= paidTotal - 0.005)
  const fromCommission   = Math.min(available, paidTotal)
  const toPayOnDelivery  = Math.max(0, paidTotal - fromCommission)
  const payFromCommission = payment === 'commission' && canUseCommission
  // Офисът трябва да е избран от списъка (за да го разпознае middleware-ът)
  const locationValid = shipping.method === 'address' ? !!shipping.location?.trim() : isOfficeLabel(shipping.location)
  const formValid = shipping.method && shipping.recipient?.trim() && shipping.phone?.trim() && locationValid
    && (variants.length === 0 || !!variant)

  return (
    <div
      onClick={onClose}
      style={{
        position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.4)', zIndex: 100,
        display: 'flex', alignItems: 'flex-start', justifyContent: 'center',
        padding: 16,
        // Отстъп отдолу за safe-area — да не се крият бутоните на мобилен
        paddingBottom: 'calc(16px + env(safe-area-inset-bottom))',
        overflowY: 'auto', WebkitOverflowScrolling: 'touch',
      }}
    >
      <div
        onClick={e => e.stopPropagation()}
        className="card"
        style={{ maxWidth: 420, width: '100%', margin: 'auto' }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 14 }}>
          {product.image_url && (
            <img src={product.image_url} alt={product.name}
              style={{ width: 56, height: 56, borderRadius: 8, objectFit: 'cover' }} />
          )}
          <div>
            <div style={{ fontWeight: 600, fontSize: 15 }}>{product.name}</div>
            <div style={{ fontSize: 12, color: 'var(--muted)' }}>
              Каталожна цена: {basePrice.toFixed(2)} €
            </div>
          </div>
        </div>

        {msg.text && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}

        {variants.length > 0 && (
          <div style={{ marginBottom: 14 }}>
            <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', display: 'block', marginBottom: 5 }}>
              Вариант *
            </label>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
              {variants.map(v => {
                const active = v.id === variantId
                return (
                  <button
                    key={v.id}
                    type="button"
                    disabled={!v.can_order}
                    aria-pressed={active}
                    onClick={() => setVariantId(v.id)}
                    style={{
                      padding: '8px 10px', borderRadius: 8, fontSize: 12, textAlign: 'left', fontFamily: 'inherit',
                      cursor: v.can_order ? 'pointer' : 'not-allowed', opacity: v.can_order ? 1 : 0.55,
                      border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                      background: active ? 'var(--accent-lt)' : 'var(--bg)',
                      color: active ? 'var(--accent-dk)' : 'var(--text)',
                      fontWeight: active ? 600 : 400,
                    }}
                  >
                    {v.title}
                    {!v.can_order && <span style={{ display: 'block', fontSize: 11, color: 'var(--muted)' }}>изчерпан</span>}
                  </button>
                )
              })}
            </div>
          </div>
        )}

        <label style={{ fontSize: 12, fontWeight: 600, color: 'var(--muted)', display: 'block', marginBottom: 5 }}>
          Количество
        </label>
        <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
          <button
            className="btn btn-sm"
            onClick={() => setQty(Math.max(1, qty - 1))}
            disabled={qty <= 1}
          >−</button>
          <input
            type="number" min="1" value={qty}
            onChange={e => setQty(Math.max(1, parseInt(e.target.value) || 1))}
            style={{ width: 70, textAlign: 'center' }}
          />
          <button className="btn btn-sm" onClick={() => setQty(qty + 1)}>+</button>
        </div>

        <div style={{
          background: 'var(--bg)', padding: 12, borderRadius: 10, marginBottom: 14, fontSize: 13,
        }}>
          {!freeDisabled && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>
                Безплатно
                {freeLocked && (
                  <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 6 }}>
                    (свободно след {freeLocked.daysRemaining}д)
                  </span>
                )}
                {gateBlocked && !freeLocked && (
                  <span style={{ fontSize: 11, color: 'var(--muted)', marginLeft: 6 }}>
                    (нужна поръчка или {freeGate?.click_threshold} клика)
                  </span>
                )}
              </span>
              <span style={{ fontWeight: 600 }}>{freeQty} бр.</span>
            </div>
          )}
          {!alwaysFree && (
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
              <span>{freeDisabled ? 'Цена' : 'Платено'} (с -{product.paid_discount_pct}%)</span>
              <span style={{ fontWeight: 600 }}>
                {paidQty} бр. × {unitPaid.toFixed(2)} €
              </span>
            </div>
          )}
          <div style={{
            display: 'flex', justifyContent: 'space-between',
            paddingTop: 6, marginTop: 6, borderTop: '1px solid var(--border)',
            fontSize: 14, fontWeight: 700,
          }}>
            <span>{payFromCommission ? 'Общо' : 'Общо за плащане'}</span>
            <span style={{ color: paidTotal > 0 ? 'var(--accent-dk)' : 'var(--muted)' }}>
              {paidTotal.toFixed(2)} €
            </span>
          </div>
          {payFromCommission && (
            <>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 4, color: '#166534' }}>
                <span>💳 От комисионната</span>
                <span style={{ fontWeight: 600 }}>−{fromCommission.toFixed(2)} €</span>
              </div>
              <div style={{
                display: 'flex', justifyContent: 'space-between',
                paddingTop: 6, marginTop: 6, borderTop: '1px solid var(--border)',
                fontSize: 14, fontWeight: 700,
              }}>
                <span>Доплащаш при получаване</span>
                <span style={{ color: toPayOnDelivery > 0 ? 'var(--accent-dk)' : 'var(--muted)' }}>
                  {toPayOnDelivery.toFixed(2)} €
                </span>
              </div>
            </>
          )}
        </div>

        {/* Начин на плащане — само ако има платена част */}
        {paidTotal > 0 && commissionPay?.supported && (
          <div style={{ marginBottom: 14 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 8 }}>
              Плащане
            </div>
            {[
              {
                value: 'commission',
                title: '💳 От изкараната комисионна',
                sub: !canUseCommission
                  ? (available > 0.005 ? `Налични: ${available.toFixed(2)} € — не стигат за ${paidTotal.toFixed(2)} €` : 'Нямаш налична комисионна')
                  : toPayOnDelivery < 0.005
                    ? `Налични: ${available.toFixed(2)} € → остават ${(available - paidTotal).toFixed(2)} €`
                    : `${fromCommission.toFixed(2)} € от комисионната + ${toPayOnDelivery.toFixed(2)} € при получаване`,
                disabled: !canUseCommission,
              },
              { value: 'self', title: '💵 Плащам сам', sub: `${paidTotal.toFixed(2)} € при получаване`, disabled: false },
            ].map(opt => {
              const active = (opt.value === 'commission' ? payFromCommission : !payFromCommission)
              return (
                <button
                  key={opt.value}
                  type="button"
                  disabled={opt.disabled}
                  onClick={() => setPayment(opt.value)}
                  style={{
                    display: 'block', width: '100%', textAlign: 'left', marginBottom: 6,
                    padding: '8px 10px', borderRadius: 8, fontFamily: 'inherit',
                    cursor: opt.disabled ? 'not-allowed' : 'pointer', opacity: opt.disabled ? 0.55 : 1,
                    border: `1px solid ${active ? 'var(--accent)' : 'var(--border)'}`,
                    background: active ? 'var(--accent-lt)' : 'var(--bg)',
                    color: active ? 'var(--accent-dk)' : 'var(--text)',
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 600 }}>{opt.title}</div>
                  <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 2 }}>{opt.sub}</div>
                </button>
              )
            })}
          </div>
        )}

        {/* Доставка */}
        <div style={{ marginBottom: 14 }}>
          <div style={{ fontSize: 12, fontWeight: 700, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.5px', marginBottom: 8 }}>
            Доставка
          </div>

          <label style={modalLabel}>Начин на доставка *</label>
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6, marginBottom: 10 }}>
            {SHIPPING_OPTIONS.map(opt => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setShipping(opt.value === shipping.method ? {} : { method: opt.value, location: '' })}
                style={{
                  padding: '8px 10px', borderRadius: 8, fontSize: 12,
                  cursor: 'pointer', textAlign: 'left',
                  border: `1px solid ${shipping.method === opt.value ? 'var(--accent)' : 'var(--border)'}`,
                  background: shipping.method === opt.value ? 'var(--accent-lt)' : 'var(--bg)',
                  color: shipping.method === opt.value ? 'var(--accent-dk)' : 'var(--text)',
                  fontWeight: shipping.method === opt.value ? 600 : 400,
                  fontFamily: 'inherit',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <label style={modalLabel}>Получател *</label>
          <input
            type="text" placeholder="Име и фамилия"
            value={shipping.recipient || ''}
            onChange={e => setShipping({ recipient: e.target.value })}
            style={{ marginBottom: 8 }}
          />

          <label style={modalLabel}>Телефон *</label>
          <input
            type="tel" placeholder="+359 88 ..."
            value={shipping.phone || ''}
            onChange={e => setShipping({ phone: e.target.value })}
            style={{ marginBottom: 8 }}
          />

          <label style={modalLabel}>
            {shipping.method === 'address' ? 'Адрес *' : 'Офис / автомат *'}
          </label>
          {shipping.method && shipping.method !== 'address' ? (
            <OfficePicker
              method={shipping.method}
              value={shipping.location || ''}
              onChange={label => setShipping({ location: label })}
              placeholder={LOCATION_PLACEHOLDER[shipping.method]}
            />
          ) : (
            <input
              type="text"
              placeholder={LOCATION_PLACEHOLDER[shipping.method] || 'Първо избери начин на доставка'}
              value={shipping.location || ''}
              onChange={e => setShipping({ location: e.target.value })}
              disabled={!shipping.method}
            />
          )}
        </div>

        <div style={{ display: 'flex', gap: 8 }}>
          <button className="btn" onClick={onClose} disabled={submitting} style={{ flex: 1 }}>
            Отказ
          </button>
          <button
            className="btn btn-primary"
            onClick={() => onSubmit(payFromCommission ? 'commission' : 'self')}
            disabled={submitting || !formValid}
            style={{ flex: 2 }}
          >
            {submitting ? 'Изпращане...' : 'Потвърди заявката'}
          </button>
        </div>
      </div>
    </div>
  )
}

const modalLabel = { fontSize: 11, fontWeight: 600, color: 'var(--muted)', display: 'block', marginBottom: 4 }
