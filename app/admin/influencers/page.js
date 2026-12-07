'use client'
import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import AdminShell from '../components/AdminShell'
import InfluencerActivity from '../components/InfluencerActivity'
import { INFLUENCER_SORTS, DEFAULT_INFLUENCER_SORT, sortInfluencers, hasActivity } from '@/lib/influencer-sort'

const PLATFORMS = ['Instagram', 'TikTok', 'YouTube', 'Facebook', 'Друга']

const CATEGORIES = [
  { value: 'influencers', label: 'Инфлуенсъри' },
  { value: 'partners',    label: 'Партньори' },
  { value: 'cosmetics',   label: 'Козметици' },
]
const categoryLabel = (v) => (CATEGORIES.find(c => c.value === v) || CATEGORIES[0]).label

const emptyForm = {
  name: '', username: '', password: '', promo_code: '', commission: 10,
  platform: 'Instagram', email: '', email_notifications: true, notes: '',
  profile_url: '', avatar_url: '', banner_url: '',
  send_password_reset: false,
  exclude_from_leaderboard: false,
  can_request_products: true,
  always_free_products: false,
  product_discount_pct: '',
  category: 'influencers',
  share_link_target: '',
  contract_url: '', contract_filename: '',
  customer_discount: '', collection_id: '',
}

export default function AdminPage() {
  const router = useRouter()
  const [influencers, setInfluencers] = useState([])
  // Сървърът връща полето само ако колоната съществува (миграцията е пусната)
  const alwaysFreeAvailable = influencers.some(i => i.always_free_products !== undefined)
  const [tab, setTab]     = useState('influencers') // 'influencers'|'partners'|'cosmetics'|'form'
  // Подредба на списъка — помни се в браузъра, за да е същата и следващия път.
  const [sortBy, setSortBy] = useState(DEFAULT_INFLUENCER_SORT)
  useEffect(() => {
    try {
      const saved = localStorage.getItem('rf-inf-sort')
      if (INFLUENCER_SORTS.some(o => o.value === saved)) setSortBy(saved)
    } catch {}
  }, [])
  const changeSort = (value) => {
    setSortBy(value)
    try { localStorage.setItem('rf-inf-sort', value) } catch {}
  }
  const [form, setForm]   = useState(emptyForm)
  const [editId, setEditId] = useState(null)
  const [originalEmail, setOriginalEmail] = useState('')
  const [allProducts, setAllProducts]               = useState([])
  const [assignedProductIds, setAssignedProductIds] = useState(new Set())
  const [msg, setMsg]     = useState({ type: '', text: '' })
  const [loading, setLoading] = useState(false)
  const [bannerUploading, setBannerUploading] = useState(false)
  const [avatarUploading, setAvatarUploading] = useState(false)
  const [contractUploading, setContractUploading] = useState(false)
  const [collections, setCollections] = useState([])
  // Кои инфлуенсъри имат проблем с промокода в Shopify (липсва / кирилица)
  const [codeProblems, setCodeProblems] = useState({})
  const [codeCheckState, setCodeCheckState] = useState('idle') // idle | checking | done | error
  const [codeModal, setCodeModal] = useState(null)             // { inf, percentage, collection_id }
  const [creatingCode, setCreatingCode] = useState(false)
  // Преминаване към нови кодове ИМЕ10: { pct, loading, rows, selected:Set, running, results, error, migrated }
  const [upgrade, setUpgrade] = useState(null)
  // 10% период: { supported, active, busy, confirm, results, error }
  const [boost, setBoost] = useState({ supported: true, active: false })
  const [pendingPayouts, setPendingPayouts]      = useState(0)
  const [pendingApplications, setPendingApplications] = useState(0)
  const [pendingProductRequests, setPendingProductRequests] = useState(0)
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false)

  const load = async () => {
    const res = await fetch('/api/admin/influencers')
    if (res.status === 401 || res.status === 403) { router.push('/login'); return }
    setInfluencers(await res.json())
  }

  useEffect(() => { load() }, []) // eslint-disable-line

  // Проверка кои промокодове реално съществуват в Shopify. Пуска се сама на
  // заден план — списъкът се показва веднага, баджовете идват след секунда.
  const checkCodes = useCallback(async () => {
    setCodeCheckState('checking')
    try {
      const res = await fetch('/api/admin/influencers/codes', { cache: 'no-store' })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || String(res.status))
      setCodeProblems(d.problems || {})
      setCodeCheckState('done')
    } catch {
      setCodeCheckState('error')
    }
  }, [])

  useEffect(() => { checkCodes() }, [checkCodes])

  const loadBoost = useCallback(() => {
    fetch('/api/admin/influencers/boost', { cache: 'no-store' })
      .then(r => r.ok ? r.json() : null)
      .then(d => d && setBoost(b => ({ ...b, supported: d.supported, active: d.active })))
      .catch(() => {})
  }, [])
  useEffect(() => { loadBoost() }, [loadBoost])

  const switchBoost = async () => {
    const active = !boost.active
    setBoost(b => ({ ...b, busy: true, error: '', results: null }))
    try {
      const res = await fetch('/api/admin/influencers/boost', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ active }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Грешка (${res.status})`)
      setBoost(b => ({ ...b, busy: false, active, results: d.results }))
    } catch (err) {
      setBoost(b => ({ ...b, busy: false, error: err.message }))
    }
  }

  // Колекциите от Shopify — нужни само за създаване на нов промо код
  useEffect(() => {
    if (tab !== 'form' || editId || collections.length) return
    fetch('/api/admin/collections')
      .then(r => r.ok ? r.json() : { collections: [] })
      .then(d => setCollections(d.collections || []))
      .catch(() => {})
  }, [tab, editId, collections.length])

  // Pending payouts + applications count за badges
  useEffect(() => {
    const fetchPending = () => {
      fetch('/api/admin/payouts?count=pending')
        .then(r => r.json())
        .then(d => setPendingPayouts(d.count || 0))
        .catch(() => {})
      fetch('/api/admin/applications?count=pending')
        .then(r => r.json())
        .then(d => setPendingApplications(d.count || 0))
        .catch(() => {})
      fetch('/api/admin/product-requests?count=pending')
        .then(r => r.json())
        .then(d => setPendingProductRequests(d.count || 0))
        .catch(() => {})
    }
    fetchPending()
    const interval = setInterval(fetchPending, 30_000)
    return () => clearInterval(interval)
  }, [])

  const setField = (k, v) => setForm(f => ({ ...f, [k]: v }))

  const createMissingCode = async () => {
    if (!codeModal || creatingCode) return
    setCreatingCode(true)
    try {
      const res = await fetch('/api/admin/influencers/codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          id: codeModal.inf.id,
          percentage: codeModal.percentage,
          collection_id: codeModal.collection_id || null,
        }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) { setMsg({ type: 'error', text: d.error || `Грешка (${res.status})` }); return }
      setMsg({ type: 'success', text: `Кодът ${d.code} е създаден в Shopify.` })
      setCodeModal(null)
      checkCodes()
    } finally {
      setCreatingCode(false)
    }
  }

  const loadUpgrade = async (pct = 10) => {
    setUpgrade({ pct, loading: true, rows: [], selected: new Set() })
    try {
      const res = await fetch(`/api/admin/influencers/upgrade-codes?pct=${pct}`, { cache: 'no-store' })
      const d = await res.json()
      if (!res.ok) throw new Error(d.error || String(res.status))
      setUpgrade({
        pct, loading: false, rows: d.rows, migrated: d.migrated,
        boostActive: d.boostActive,
        selected: new Set(d.rows.filter(r => r.status === 'ready').map(r => r.id)),
      })
    } catch (err) {
      setUpgrade({ pct, loading: false, rows: [], selected: new Set(), error: err.message })
    }
  }

  const runUpgrade = async () => {
    if (!upgrade || upgrade.running || !upgrade.selected.size) return
    setUpgrade(u => ({ ...u, running: true, error: '' }))
    try {
      const res = await fetch('/api/admin/influencers/upgrade-codes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ pct: upgrade.pct, ids: [...upgrade.selected], codes: upgrade.custom || {} }),
      })
      const d = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(d.error || `Грешка (${res.status})`)
      setUpgrade(u => ({ ...u, running: false, results: d.results }))
      load()
      checkCodes()
    } catch (err) {
      setUpgrade(u => ({ ...u, running: false, error: err.message }))
    }
  }

  const openCodeModal = (inf) => {
    setCodeModal({ inf, percentage: '10', collection_id: '' })
    if (!collections.length) {
      fetch('/api/admin/collections')
        .then(r => r.ok ? r.json() : { collections: [] })
        .then(d => setCollections(d.collections || []))
        .catch(() => {})
    }
  }

  const uploadImage = async (file, kind) => {
    const setter = kind === 'banner' ? setBannerUploading : setAvatarUploading
    setter(true)
    setMsg({})

    const fd = new FormData()
    fd.append('file', file)
    fd.append('kind', kind === 'banner' ? 'banners' : 'avatars')

    const res = await fetch('/api/admin/settings/upload', { method: 'POST', body: fd })
    const data = await res.json()
    setter(false)

    if (!res.ok) {
      setMsg({ type: 'error', text: data.error || 'Грешка при качване' })
      return
    }

    if (kind === 'banner') setField('banner_url', data.url)
    else setField('avatar_url', data.url)
  }

  const uploadContract = async (file) => {
    if (!file) return
    setContractUploading(true)
    setMsg({})
    const fd = new FormData()
    fd.append('file', file)
    const res = await fetch('/api/admin/influencers/upload-contract', { method: 'POST', body: fd })
    const data = await res.json()
    setContractUploading(false)
    if (!res.ok) {
      setMsg({ type: 'error', text: data.error || 'Грешка при качване на договора' })
      return
    }
    setField('contract_url', data.url)
    setField('contract_filename', data.filename || file.name)
  }

  const handleSubmit = async (e) => {
    e.preventDefault()
    setLoading(true)
    setMsg({})

    const method = editId ? 'PATCH' : 'POST'
    const body   = editId ? { id: editId, ...form } : form

    // Hard timeout: не оставяме бутона да се блокира ако сървърът виси
    const controller = new AbortController()
    const timeoutId = setTimeout(() => controller.abort(), 30_000)

    try {
      const res = await fetch('/api/admin/influencers', {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
        signal: controller.signal,
      })
      const data = await res.json().catch(() => ({}))

      if (!res.ok) {
        setMsg({ type: 'error', text: data.error || `Грешка (${res.status})` })
        return
      }

      const resetSent = editId && form.send_password_reset && form.email && form.email !== originalEmail
      setMsg({
        type: 'success',
        text: editId
          ? (resetSent ? 'Инфлуенсърът е обновен. Изпратен е welcome мейл на новия адрес.' : 'Инфлуенсърът е обновен.')
          : `${data.name} е добавен с код ${data.promo_code}.`,
      })
      setForm(emptyForm)
      setEditId(null)
      setOriginalEmail('')
      load()
      setTimeout(() => setTab('list'), 1200)
    } catch (err) {
      const msg = err.name === 'AbortError'
        ? 'Заявката се забави твърде много. Опитай отново.'
        : `Мрежова грешка: ${err.message || 'неизвестна'}`
      setMsg({ type: 'error', text: msg })
    } finally {
      clearTimeout(timeoutId)
      setLoading(false)
    }
  }

  const startEdit = async (inf) => {
    setEditId(inf.id)
    setOriginalEmail(inf.email || '')
    setForm({
      name: inf.name, username: inf.username, password: '',
      promo_code: inf.promo_code || '', commission: inf.commission,
      platform: inf.platform || 'Instagram', email: inf.email || '',
      email_notifications: inf.email_notifications !== false,
      notes: inf.notes || '',
      profile_url: inf.profile_url || '',
      avatar_url:  inf.avatar_url  || '',
      banner_url:  inf.banner_url  || '',
      send_password_reset: false,
      exclude_from_leaderboard: inf.exclude_from_leaderboard === true,
      can_request_products: inf.can_request_products !== false,
      always_free_products: inf.always_free_products === true,
      product_discount_pct: inf.product_discount_pct ?? '',
      category: inf.category || 'influencers',
      share_link_target: inf.share_link_target || '',
      contract_url: inf.contract_url || '',
      contract_filename: inf.contract_filename || '',
      customer_discount: '', collection_id: '',
    })
    setTab('form')
    setMsg({})

    // Зареждаме каталога и индивидуалните присвоявания за този инфлуенсър
    const [prodRes, assignRes] = await Promise.all([
      fetch('/api/admin/request-products').then(r => r.ok ? r.json() : []),
      fetch(`/api/admin/influencer-products?influencer_id=${inf.id}`).then(r => r.ok ? r.json() : []),
    ])
    setAllProducts(prodRes || [])
    setAssignedProductIds(new Set(assignRes || []))
  }

  const toggleProductAccess = async (productId, willAssign) => {
    if (willAssign) {
      await fetch('/api/admin/influencer-products', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ influencer_id: editId, request_product_id: productId }),
      })
      setAssignedProductIds(s => new Set(s).add(productId))
    } else {
      await fetch(`/api/admin/influencer-products?influencer_id=${editId}&request_product_id=${productId}`, {
        method: 'DELETE',
      })
      setAssignedProductIds(s => { const n = new Set(s); n.delete(productId); return n })
    }
  }

  const toggleActive = async (inf) => {
    await fetch('/api/admin/influencers', {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: inf.id, active: !inf.active }),
    })
    load()
  }

  const seedDemo = async () => {
    if (!confirm(
      'Това ще ПРЕСЪЗДАДЕ демо акаунта (изтрива стария + всичките му данни и сипва нови fake поръчки/кликове/payouts).\n\n' +
      'Логин данните остават същите. Продължи?'
    )) return
    const res = await fetch('/api/admin/seed-demo', { method: 'POST' })
    const data = await res.json()
    if (!res.ok) {
      alert('Грешка: ' + (data.error || 'неизвестна'))
      return
    }
    const { credentials, stats } = data
    alert(
      'Demo акаунт е готов!\n\n' +
      `Username: ${credentials.username}\n` +
      `Парола:   ${credentials.password}\n` +
      `Промокод: ${credentials.promo_code}\n` +
      `Login:    ${window.location.origin}${credentials.login_url}\n\n` +
      `Заредени: ${stats.orders} поръчки · ${stats.clicks} клика · ` +
      `${stats.payouts} payouts · ${stats.product_requests} заявки за продукт`
    )
  }

  const sendPasswordResetLink = async (inf) => {
    if (!inf.email) {
      alert(`${inf.name} няма записан имейл. Добави първо.`)
      return
    }
    if (!confirm(`Да изпратя линк за нова парола на ${inf.email}?`)) return
    const res = await fetch('/api/admin/influencers/send-password-reset', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: inf.id }),
    })
    const data = await res.json()
    if (!res.ok) {
      alert(data.error || 'Грешка при изпращане')
      return
    }
    alert(`Линк за нова парола е изпратен на ${data.sentTo}.`)
  }

  const deleteInfluencer = async (inf) => {
    const ok = confirm(
      `Сигурен ли си че искаш да ИЗТРИЕШ инфлуенсъра "${inf.name}"?\n\n` +
      `Това ще премахне:\n` +
      `• ${inf.orderCount || 0} поръчки\n` +
      `• Всички сесии и история\n\n` +
      `Действието е НЕОБРАТИМО.`
    )
    if (!ok) return
    const res = await fetch(`/api/admin/influencers?id=${inf.id}`, { method: 'DELETE' })
    if (!res.ok) {
      const data = await res.json().catch(() => ({}))
      alert(data.error || 'Грешка при изтриване')
      return
    }
    load()
  }

  const logout = async () => {
    await fetch('/api/auth/logout', { method: 'POST' })
    router.push('/login')
  }

  const fmtEur = (n) => `${Number(n || 0).toFixed(2)} €`
  // Дата + час на приемане на общите условия (в локалното време на браузъра)
  const fmtDateTime = (iso) => {
    try {
      return new Date(iso).toLocaleString('bg-BG', {
        day: '2-digit', month: '2-digit', year: 'numeric',
        hour: '2-digit', minute: '2-digit',
      })
    } catch { return iso }
  }
  const totOrders = influencers.reduce((s, i) => s + (i.orderCount || 0), 0)
  const totComm   = influencers.reduce((s, i) => s + (i.totalCommission || 0), 0)

  return (
    <AdminShell>
      <div className="main-container">
      {/* Старият header + mobile drawer са заменени от AdminShell — скриваме ги */}
      {false && (<>
      <header className="header-bar">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, minWidth: 0 }}>
          <div style={{
            width: 32, height: 32, borderRadius: 8, background: 'var(--info-lt)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0,
          }}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#185FA5" strokeWidth="2">
              <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/>
            </svg>
          </div>
          <div style={{ minWidth: 0 }}>
            <div style={{ fontWeight: 600, fontSize: 13 }}>Admin панел</div>
            <div style={{ fontSize: 11, color: 'var(--muted)' }}>Управление на инфлуенсъри</div>
          </div>
        </div>
        <div className="header-actions">
          <button
            className="btn btn-sm"
            onClick={() => router.push('/admin/applications')}
            title="Заявки за инфлуенсъри"
            style={{ position: 'relative' }}
          >
            📨 Заявки
            {pendingApplications > 0 && (
              <span style={{
                position: 'absolute',
                top: -6, right: -6,
                background: '#dc2626',
                color: '#fff',
                fontSize: 10,
                fontWeight: 700,
                minWidth: 18,
                height: 18,
                borderRadius: 9,
                padding: '0 5px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid var(--surface)',
                lineHeight: 1,
              }}>{pendingApplications}</span>
            )}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => router.push('/admin/payouts')}
            title="Заявки за изплащане"
            style={{ position: 'relative' }}
          >
            💰 Изплащане
            {pendingPayouts > 0 && (
              <span style={{
                position: 'absolute',
                top: -6, right: -6,
                background: '#dc2626',
                color: '#fff',
                fontSize: 10,
                fontWeight: 700,
                minWidth: 18,
                height: 18,
                borderRadius: 9,
                padding: '0 5px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid var(--surface)',
                lineHeight: 1,
              }}>{pendingPayouts}</span>
            )}
          </button>
          <button
            className="btn btn-sm"
            onClick={() => router.push('/admin/product-requests')}
            title="Заявки за продукти от инфлуенсъри"
            style={{ position: 'relative' }}
          >
            🎁 Заявки
            {pendingProductRequests > 0 && (
              <span style={{
                position: 'absolute',
                top: -6, right: -6,
                background: '#dc2626',
                color: '#fff',
                fontSize: 10,
                fontWeight: 700,
                minWidth: 18,
                height: 18,
                borderRadius: 9,
                padding: '0 5px',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                border: '2px solid var(--surface)',
                lineHeight: 1,
              }}>{pendingProductRequests}</span>
            )}
          </button>
          <button className="btn btn-sm" onClick={() => router.push('/admin/orders')} title="Всички поръчки през промокод">📋 Поръчки</button>
          <button className="btn btn-sm" onClick={() => router.push('/admin/request-products')} title="Каталог за заявки">🎁 Каталог</button>
          <button className="btn btn-sm" onClick={() => router.push('/admin/sessions')} title="История на влизанията">👤 Сесии</button>
          <button className="btn btn-sm" onClick={() => router.push('/admin/settings')} title="Брандинг настройки">⚙ Настройки</button>
          <button
            className="btn btn-sm"
            style={{ background: '#fef3c7', color: '#92400e', border: '1px solid #fcd34d' }}
            onClick={seedDemo}
            title="Пресъздай demo акаунт за показване на партньори"
          >🎭 Demo акаунт</button>
          <button className="btn btn-sm btn-ghost" onClick={logout}>Изход</button>
        </div>

        {/* Hamburger — само на мобилен */}
        <button
          className="mobile-menu-btn"
          onClick={() => setMobileMenuOpen(true)}
          aria-label="Меню"
        >
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
            <line x1="4" y1="7"  x2="20" y2="7"  />
            <line x1="4" y1="12" x2="20" y2="12" />
            <line x1="4" y1="17" x2="20" y2="17" />
          </svg>
          {(pendingApplications + pendingPayouts + pendingProductRequests) > 0 && (
            <span style={{
              position: 'absolute', top: -4, right: -4,
              background: '#dc2626', color: '#fff',
              fontSize: 10, fontWeight: 700,
              minWidth: 16, height: 16, borderRadius: 8,
              padding: '0 4px', display: 'inline-flex',
              alignItems: 'center', justifyContent: 'center',
              border: '2px solid var(--surface)', lineHeight: 1,
            }}>{pendingApplications + pendingPayouts + pendingProductRequests}</span>
          )}
        </button>
      </header>

      {/* Mobile drawer */}
      {mobileMenuOpen && (
        <>
          <div className="mobile-drawer-overlay" onClick={() => setMobileMenuOpen(false)} />
          <div className="mobile-drawer">
            <div className="mobile-drawer-header">
              <div style={{ fontWeight: 700, fontSize: 14 }}>Меню</div>
              <button
                className="btn btn-sm btn-ghost"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Затвори"
                style={{ fontSize: 18, padding: '4px 10px' }}
              >✕</button>
            </div>

            {[
              { icon: '📨', label: 'Заявки за инфлуенсъри', path: '/admin/applications', count: pendingApplications },
              { icon: '💰', label: 'Изплащане',             path: '/admin/payouts',      count: pendingPayouts },
              { icon: '🎁', label: 'Заявки за продукти',    path: '/admin/product-requests', count: pendingProductRequests },
              { icon: '📋', label: 'Всички поръчки',        path: '/admin/orders' },
              { icon: '🎁', label: 'Каталог продукти',       path: '/admin/request-products' },
              { icon: '👤', label: 'Сесии',                  path: '/admin/sessions' },
              { icon: '⚙',  label: 'Настройки',              path: '/admin/settings' },
            ].map(item => (
              <button
                key={item.path}
                className="mobile-drawer-item"
                onClick={() => { setMobileMenuOpen(false); router.push(item.path) }}
              >
                <span className="icon">{item.icon}</span>
                <span>{item.label}</span>
                {item.count > 0 && <span className="badge-count">{item.count}</span>}
              </button>
            ))}

            <button
              className="mobile-drawer-item"
              onClick={() => { setMobileMenuOpen(false); seedDemo() }}
              style={{ marginTop: 12, background: '#fef3c7', color: '#92400e' }}
            >
              <span className="icon">🎭</span>
              <span>Demo акаунт</span>
            </button>

            <button
              className="mobile-drawer-item"
              onClick={() => { setMobileMenuOpen(false); logout() }}
              style={{ marginTop: 4, color: '#dc2626' }}
            >
              <span className="icon">↪</span>
              <span>Изход</span>
            </button>
          </div>
        </>
      )}
      </>)}{/* ← край на скрития блок */}

      <div style={{ marginBottom: 20, paddingTop: 8, display: 'flex', alignItems: 'flex-start', gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1 style={{ fontSize: 24, fontWeight: 700, letterSpacing: '-0.02em' }}>Инфлуенсъри</h1>
          <div style={{ fontSize: 13, color: 'var(--muted)', marginTop: 4 }}>Управление, редакция и добавяне</div>
        </div>
        <div style={{ textAlign: 'right' }}>
          <button
            className="btn btn-sm"
            onClick={checkCodes}
            disabled={codeCheckState === 'checking'}
            title="Проверява дали всеки промокод реално съществува в Shopify"
            style={{ whiteSpace: 'nowrap' }}
          >{codeCheckState === 'checking' ? '⟳ Проверявам…' : '🏷 Провери промокодовете'}</button>
          <button
            className="btn btn-sm"
            onClick={() => loadUpgrade(10)}
            title="Създава 10% код ИМЕ10 до основния код на всеки инфлуенсър"
            style={{ whiteSpace: 'nowrap', marginLeft: 6 }}
          >＋ Създай 10% кодове</button>
          <button
            className={`btn btn-sm ${boost.active ? 'btn-primary' : ''}`}
            onClick={() => setBoost(b => ({ ...b, confirm: true, results: null, error: '' }))}
            disabled={!boost.supported}
            title={boost.supported ? 'Кой код получават клиентите в момента' : 'Пусни supabase/migration_boost_code.sql'}
            style={{ whiteSpace: 'nowrap', marginLeft: 6 }}
          >{boost.active ? '🔟 Активен: 10% код' : '5️⃣ Активен: 5% код'}</button>
          <div style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
            {codeCheckState === 'checking' && 'проверявам в Shopify…'}
            {codeCheckState === 'error'    && 'проверката не мина — опитай пак'}
            {codeCheckState === 'done' && (
              Object.keys(codeProblems).length
                ? <span style={{ color: '#991b1b', fontWeight: 600 }}>
                    {Object.keys(codeProblems).length} проблемни кода
                  </span>
                : 'всички кодове са наред'
            )}
          </div>
        </div>
      </div>

      <section>
        {/* Tabs — категории + добавяне */}
        <div style={{ display: 'flex', gap: 2, borderBottom: '1px solid var(--border)', marginBottom: '1.5rem', flexWrap: 'wrap' }}>
          {[
            ...CATEGORIES.map(c => {
              const n = influencers.filter(i => (i.category || 'influencers') === c.value).length
              return [c.value, `${c.label}${n ? ` (${n})` : ''}`]
            }),
            ['activity', '📊 Активност'],
            ['form', editId ? 'Редактиране' : '＋ Добави нов'],
          ].map(([id, label]) => (
            <button
              key={id}
              onClick={() => { setTab(id); if (id === 'form' && !editId) { setForm(emptyForm); setMsg({}) } }}
              style={{
                padding: '8px 16px', fontSize: 13, fontWeight: 500, cursor: 'pointer',
                border: 'none', background: 'none', fontFamily: 'inherit',
                color: tab === id ? 'var(--accent)' : 'var(--muted)',
                borderBottom: `2px solid ${tab === id ? 'var(--accent)' : 'transparent'}`,
                marginBottom: -1,
              }}
            >{label}</button>
          ))}
        </div>

        {tab === 'activity' && <InfluencerActivity />}

        {tab !== 'form' && tab !== 'activity' && (
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap', marginBottom: 10 }}>
            <label htmlFor="inf-sort" style={{ fontSize: 12, color: 'var(--muted)' }}>Подредба:</label>
            <select
              id="inf-sort"
              value={sortBy}
              onChange={e => changeSort(e.target.value)}
              style={{ width: 'auto', flex: '0 0 auto', fontSize: 13, fontWeight: 600, padding: '6px 10px', borderRadius: 8, border: '1px solid var(--border)', background: 'var(--surface, #fff)', color: 'inherit', fontFamily: 'inherit', cursor: 'pointer' }}
            >
              {INFLUENCER_SORTS.map(o => <option key={o.value} value={o.value}>{o.label}</option>)}
            </select>
            {sortBy === 'effective' && (
              <span style={{ fontSize: 11, color: 'var(--muted)', flex: '1 1 260px' }}>
                най-отгоре са тези с най-много поръчки за последните 90 дни, после по кликове за 90 дни, после по всички поръчки; деактивираните са най-долу
              </span>
            )}
          </div>
        )}

        {tab !== 'form' && tab !== 'activity' && (
          <div className="card table-wrap">
            <table style={{ fontSize: 12 }}>
              <thead><tr>
                <th>Инфлуенсър</th>
                <th>Активност</th>
                <th style={{ textAlign: 'right' }}>Финанси</th>
                <th>Статус</th>
                <th>Действия</th>
              </tr></thead>
              <tbody>
                {sortInfluencers(influencers.filter(inf => (inf.category || 'influencers') === tab), sortBy).map((inf, idx) => (
                  <tr key={inf.id} style={{ verticalAlign: 'top' }}>
                    {/* Инфлуенсър: avatar + name + username · platform + промокод + мейл icon */}
                    <td style={{ padding: '8px 6px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                        {/* място в подредбата „Най-ефективни“ — само за профили с активност */}
                        {sortBy === 'effective' && (
                          <span style={{ width: 20, flexShrink: 0, textAlign: 'right', fontSize: 11, fontWeight: 700, color: 'var(--muted)', fontVariantNumeric: 'tabular-nums' }}>
                            {hasActivity(inf) && inf.active !== false ? idx + 1 : ''}
                          </span>
                        )}
                        {inf.avatar_url ? (
                          <img
                            src={inf.avatar_url}
                            alt={inf.name}
                            style={{ width: 32, height: 32, borderRadius: '50%', objectFit: 'cover', flexShrink: 0 }}
                          />
                        ) : (
                          <div style={{
                            width: 32, height: 32, borderRadius: '50%',
                            background: 'var(--accent-lt)', display: 'flex',
                            alignItems: 'center', justifyContent: 'center',
                            fontSize: 11, fontWeight: 700, color: 'var(--accent-dk)', flexShrink: 0,
                          }}>
                            {inf.name?.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 600 }}>
                            {inf.name}
                            {inf.email && (
                              <span title={inf.email} style={{ marginLeft: 6, fontSize: 11 }}>
                                {inf.email_notifications !== false ? '📧' : '🔕'}
                              </span>
                            )}
                          </div>
                          <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                            {inf.username} · {inf.platform}
                          </div>
                          <code style={{
                            background: 'var(--bg)', padding: '0 5px', borderRadius: 3,
                            fontSize: 10, marginTop: 2, display: 'inline-block',
                          }}>{inf.promo_code}</code>
                          {inf.boost_code && (
                            <code style={{
                              background: boost.active ? 'var(--accent-lt)' : 'var(--bg)', padding: '0 5px', borderRadius: 3,
                              fontSize: 10, marginTop: 2, marginLeft: 4, display: 'inline-block',
                              color: boost.active ? 'var(--accent-dk)' : 'var(--muted)',
                              textDecoration: boost.active ? 'none' : 'line-through',
                            }} title={boost.active ? '10% кодът е активен' : '10% кодът е изключен'}>{inf.boost_code}</code>
                          )}
                          {inf.old_codes?.length > 0 && (
                            <div style={{ fontSize: 10, color: 'var(--muted)', marginTop: 2 }} title="Предишни кодове — поръчките по тях също се засичат">
                              и: {inf.old_codes.join(', ')}
                            </div>
                          )}
                        </div>
                      </div>
                    </td>

                    {/* Активност: кликове + поръчки stacked */}
                    <td style={{ padding: '8px 6px' }}>
                      <div>
                        <span style={{ color: inf.clickCount > 0 ? 'var(--accent)' : 'var(--muted)', fontWeight: 600 }}>
                          {inf.clickCount || 0}
                        </span>
                        <span style={{ color: 'var(--muted)', fontSize: 10 }}> клика 90д</span>
                      </div>
                      <div>
                        <span style={{ color: inf.recentOrderCount > 0 ? 'var(--accent)' : 'var(--muted)', fontWeight: 600 }}>
                          {inf.recentOrderCount || 0}
                        </span>
                        <span style={{ color: 'var(--muted)', fontSize: 10 }}> поръчки 90д</span>
                      </div>
                      <div style={{ color: 'var(--muted)', fontSize: 10 }}>
                        общо <span style={{ fontWeight: 600, color: 'var(--text, inherit)' }}>{inf.orderCount || 0}</span> поръчки
                      </div>
                    </td>

                    {/* Финанси: Дължимо (голямо) + приход (малко) + ком % */}
                    <td style={{ padding: '8px 6px', textAlign: 'right' }}>
                      <div style={{ color: 'var(--accent)', fontWeight: 700 }}>{fmtEur(inf.totalCommission)}</div>
                      <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                        приход {fmtEur(inf.totalRevenue)}
                      </div>
                      <div style={{ fontSize: 10, color: 'var(--muted)' }}>
                        ком. {inf.commission}%
                      </div>
                    </td>

                    {/* Статус */}
                    <td style={{ padding: '8px 6px' }}>
                      <div style={{ display: 'flex', flexDirection: 'column', gap: 3, alignItems: 'flex-start' }}>
                        <span className={`badge ${inf.active ? 'badge-green' : 'badge-gray'}`} style={{ fontSize: 10 }}>
                          {inf.active ? 'Активен' : 'Неактивен'}
                        </span>
                        {inf.exclude_from_leaderboard && (
                          <span
                            className="badge"
                            title="Не участва в класацията"
                            style={{ background: '#fee2e2', color: '#991b1b', fontSize: 9 }}
                          >
                            🚫 Извън клас.
                          </span>
                        )}
                        {/* Промокод в Shopify — липсва или е с не-латински знак */}
                        {codeProblems[inf.id] && (
                          <span
                            className="badge"
                            title={codeProblems[inf.id].reason === 'non_latin'
                              ? `Кодът съдържа не-латински знак (${codeProblems[inf.id].badChars}). Shopify никога няма да го намери и поръчките с него не се засичат. Поправи кода в профила.`
                              : `Кодът ${codeProblems[inf.id].code} не съществува в Shopify — поръчки с него няма да се появят.`}
                            style={{ background: '#fee2e2', color: '#991b1b', fontSize: 9, whiteSpace: 'nowrap' }}
                          >
                            {codeProblems[inf.id].reason === 'non_latin' ? '⚠ Кодът е с кирилица' : '⚠ Няма код в Shopify'}
                          </span>
                        )}
                        {/* Общи условия — кога са приети (доказателство при спор) */}
                        {inf.terms_accepted_at ? (
                          <span
                            className="badge"
                            title={`Приел е Общите условия на ${fmtDateTime(inf.terms_accepted_at)} ч.${inf.terms_outdated ? ' — след това е качена нова версия, предстои ново приемане.' : ''}`}
                            style={{
                              background: inf.terms_outdated ? '#fef3c7' : '#dcfce7',
                              color:      inf.terms_outdated ? '#92400e' : '#166534',
                              fontSize: 9, whiteSpace: 'nowrap',
                            }}
                          >
                            {inf.terms_outdated ? '⚠ ОУ' : '✓ ОУ'} {fmtDateTime(inf.terms_accepted_at)}
                          </span>
                        ) : (
                          <span
                            className="badge"
                            title="Не е приел Общите условия"
                            style={{ background: '#fee2e2', color: '#991b1b', fontSize: 9 }}
                          >
                            ✕ ОУ неприети
                          </span>
                        )}
                      </div>
                    </td>

                    {/* Действия: 6 бутона, по-компактни */}
                    <td style={{ padding: '8px 6px' }}>
                      <div style={{ display: 'flex', gap: 2, flexWrap: 'wrap' }}>
                        <button className="btn btn-sm" onClick={() => router.push(`/admin/view/${inf.id}`)} title="Виж изгледа на инфлуенсъра" style={actionBtnStyle}>👁</button>
                        {inf.profile_url ? (
                          <a
                            className="btn btn-sm"
                            href={inf.profile_url}
                            target="_blank"
                            rel="noopener noreferrer"
                            title={`Отвори профил в ${inf.platform || 'соц. мрежа'}`}
                            style={{ ...actionBtnStyle, textDecoration: 'none' }}
                          >{
                            ({
                              Instagram: '📷',
                              TikTok:    '🎵',
                              YouTube:   '▶',
                              Facebook:  '👤',
                            })[inf.platform] || '🔗'
                          }</a>
                        ) : (
                          <button
                            className="btn btn-sm"
                            title="Няма зададен линк към профил"
                            disabled
                            style={{ ...actionBtnStyle, opacity: 0.4, cursor: 'not-allowed' }}
                          >🔗</button>
                        )}
                        {codeProblems[inf.id]?.reason === 'missing' && (
                          <button
                            className="btn btn-sm"
                            onClick={() => openCodeModal(inf)}
                            title={`Създай кода ${inf.promo_code} в Shopify`}
                            style={{ ...actionBtnStyle, background: '#fee2e2', color: '#991b1b' }}
                          >🏷</button>
                        )}
                        <button className="btn btn-sm" onClick={() => router.push(`/admin/messages?to=${inf.id}`)} title="Изпрати съобщение" style={actionBtnStyle}>✉</button>
                        <button className="btn btn-sm" onClick={() => startEdit(inf)} title="Редактиране" style={actionBtnStyle}>✎</button>
                        <button
                          className="btn btn-sm"
                          onClick={() => sendPasswordResetLink(inf)}
                          title="Прати линк за нова парола"
                          disabled={!inf.email}
                          style={{ ...actionBtnStyle, ...(!inf.email ? { opacity: 0.4, cursor: 'not-allowed' } : {}) }}
                        >🔑</button>
                        <button className="btn btn-sm btn-ghost" onClick={() => toggleActive(inf)} title={inf.active ? 'Деактивирай' : 'Активирай'} style={actionBtnStyle}>
                          {inf.active ? '⏸' : '▶'}
                        </button>
                        <button
                          className="btn btn-sm btn-danger"
                          onClick={() => deleteInfluencer(inf)}
                          title="Изтрий инфлуенсъра (необратимо)"
                          style={actionBtnStyle}
                        >🗑</button>
                      </div>
                    </td>
                  </tr>
                ))}
                {influencers.length === 0 && (
                  <tr><td colSpan={5} style={{ textAlign: 'center', color: 'var(--muted)', padding: '2rem' }}>
                    Няма добавени инфлуенсъри.{' '}
                    <button className="btn btn-sm" style={{ marginLeft: 8 }} onClick={() => setTab('form')}>Добави първия</button>
                  </td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}

        {tab === 'form' && (
          <div className="card" style={{ maxWidth: 560 }}>
            <h2 style={{ fontSize: 15, fontWeight: 600, marginBottom: '1rem' }}>
              {editId ? 'Редактиране на инфлуенсър' : 'Нов инфлуенсър'}
            </h2>
            {msg.text && <div className={`alert alert-${msg.type}`}>{msg.text}</div>}
            <form onSubmit={handleSubmit} style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div className="grid-2">
                <div>
                  <label style={labelStyle}>Пълно име *</label>
                  <input value={form.name} onChange={e => setField('name', e.target.value)} placeholder="Мария Иванова" required />
                </div>
                <div>
                  <label style={labelStyle}>Потр. име за вход *</label>
                  <input value={form.username} onChange={e => setField('username', e.target.value)} placeholder="maria_style" required />
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label style={labelStyle}>
                    {editId ? 'Нова парола (остави празно за без промяна)' : 'Парола (опц. — иначе инфлуенсърът ще си зададе)'}
                  </label>
                  <input
                    type="password" value={form.password}
                    onChange={e => setField('password', e.target.value)}
                    placeholder={editId ? '••••••••' : 'Остави празно за линк по мейл'}
                  />
                </div>
                <div>
                  <label style={labelStyle}>Промокод Shopify (опционално)</label>
                  <input value={form.promo_code} onChange={e => setField('promo_code', e.target.value.toUpperCase())} placeholder="MARIA15" style={{ textTransform: 'uppercase' }} />
                  <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                    Остави празно за инфлуенсъри без commission setup (само за клик статистики).
                  </p>
                </div>
              </div>

              {/* Създаване на кода в Shopify — само при нов инфлуенсър.
                  Празна отстъпка = кодът вече съществува и не се пипа. */}
              {!editId && (
                <div style={{
                  border: '1px solid var(--border)', borderRadius: 10,
                  padding: 12, background: 'var(--bg)',
                }}>
                  <div style={{ fontSize: 12, fontWeight: 700, marginBottom: 8 }}>
                    🏷 Създаване на кода в Shopify
                  </div>
                  <div className="grid-2">
                    <div>
                      <label style={labelStyle}>Отстъпка за клиента (%)</label>
                      <input
                        type="number" min="0" max="100" step="1"
                        value={form.customer_discount}
                        onChange={e => setField('customer_discount', e.target.value)}
                        placeholder="напр. 15"
                        disabled={!form.promo_code}
                      />
                    </div>
                    <div>
                      <label style={labelStyle}>Колекция (по избор)</label>
                      <select value={form.collection_id} onChange={e => setField('collection_id', e.target.value)} disabled={!form.promo_code}>
                        <option value="">— Всички продукти —</option>
                        {collections.map(c => (
                          <option key={c.id} value={c.id}>{c.title}</option>
                        ))}
                      </select>
                    </div>
                  </div>
                  <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 6 }}>
                    {form.promo_code
                      ? <>Попълниш ли отстъпка, порталът създава кода <strong>{form.promo_code}</strong> в
                         Shopify. Остави я празна, ако кодът вече съществува там.</>
                      : <>Първо въведи промокод отгоре. После, ако попълниш и отстъпка,
                         порталът ще създаде кода в Shopify вместо теб.</>}
                  </p>
                </div>
              )}
              <div className="grid-2">
                <div>
                  <label style={labelStyle}>Комисионна (%)</label>
                  <input type="number" min="0" max="100" step="0.5" value={form.commission} onChange={e => setField('commission', e.target.value)} />
                </div>
                <div>
                  <label style={labelStyle}>Платформа</label>
                  <select value={form.platform} onChange={e => setField('platform', e.target.value)}>
                    {PLATFORMS.map(p => <option key={p}>{p}</option>)}
                  </select>
                </div>
              </div>
              <div className="grid-2">
                <div>
                  <label style={labelStyle}>Категория</label>
                  <select value={form.category} onChange={e => setField('category', e.target.value)}>
                    {CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                  </select>
                </div>
              </div>

              {/* Профилен линк */}
              <div>
                <label style={labelStyle}>Линк към профил в социалните мрежи</label>
                <input
                  value={form.profile_url}
                  onChange={e => setField('profile_url', e.target.value)}
                  placeholder="https://www.instagram.com/maria_style"
                />
              </div>

              {/* Avatar — авто URL или upload от компютъра */}
              <div>
                <label style={labelStyle}>Профилна снимка</label>
                <div style={{ display: 'flex', gap: 12, alignItems: 'center', marginBottom: 6 }}>
                  {form.avatar_url ? (
                    <img
                      src={form.avatar_url}
                      alt="avatar"
                      style={{ width: 48, height: 48, borderRadius: '50%', objectFit: 'cover', border: '2px solid var(--border)' }}
                      onError={e => { e.target.style.display = 'none' }}
                    />
                  ) : (
                    <div style={{
                      width: 48, height: 48, borderRadius: '50%',
                      background: 'var(--accent-lt)', display: 'flex',
                      alignItems: 'center', justifyContent: 'center',
                      fontSize: 14, fontWeight: 700, color: 'var(--accent-dk)',
                    }}>{form.name?.slice(0, 2).toUpperCase() || '??'}</div>
                  )}
                  <div style={{ flex: 1, display: 'flex', gap: 6 }}>
                    <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                      {avatarUploading ? '⟳' : '📤 От компютъра'}
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        onChange={e => e.target.files?.[0] && uploadImage(e.target.files[0], 'avatar')}
                        disabled={avatarUploading}
                        style={{ display: 'none' }}
                      />
                    </label>
                    {form.avatar_url && (
                      <button
                        type="button"
                        className="btn btn-sm btn-ghost"
                        style={{ color: 'var(--danger)' }}
                        onClick={() => setField('avatar_url', '')}
                      >Премахни</button>
                    )}
                  </div>
                </div>
                <input
                  value={form.avatar_url}
                  onChange={e => setField('avatar_url', e.target.value)}
                  placeholder="Или поставете URL директно..."
                  style={{ fontSize: 12 }}
                />
              </div>

              {/* Banner — голяма снимка на топа на dashboard-а */}
              <div>
                <label style={labelStyle}>Голяма снимка за dashboard-а (banner)</label>
                <div style={{
                  width: '100%', height: 100, borderRadius: 10,
                  background: 'var(--bg)', border: '1px solid var(--border)',
                  backgroundImage: form.banner_url ? `url(${form.banner_url})` : 'none',
                  backgroundSize: 'cover', backgroundPosition: 'center',
                  marginBottom: 8, display: 'flex', alignItems: 'center', justifyContent: 'center',
                }}>
                  {!form.banner_url && <span style={{ fontSize: 11, color: 'var(--muted)' }}>Няма снимка</span>}
                </div>
                <div style={{ display: 'flex', gap: 6, marginBottom: 6 }}>
                  <label className="btn btn-sm" style={{ cursor: 'pointer' }}>
                    {bannerUploading ? '⟳ Качване...' : '📤 Качи снимка'}
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={e => e.target.files?.[0] && uploadImage(e.target.files[0], 'banner')}
                      disabled={bannerUploading}
                      style={{ display: 'none' }}
                    />
                  </label>
                  {form.banner_url && (
                    <button
                      type="button"
                      className="btn btn-sm btn-ghost"
                      style={{ color: 'var(--danger)' }}
                      onClick={() => setField('banner_url', '')}
                    >Премахни</button>
                  )}
                </div>
                <input
                  value={form.banner_url}
                  onChange={e => setField('banner_url', e.target.value)}
                  placeholder="Или поставете URL директно..."
                  style={{ fontSize: 12 }}
                />
                <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                  Препоръчителни размери: 1600×500 px. Макс 5 MB.
                </p>
              </div>

              <div className="grid-2">
                <div>
                  <label style={labelStyle}>Мейл адрес</label>
                  <input type="email" value={form.email} onChange={e => setField('email', e.target.value)} placeholder="maria@example.com" />
                  {editId && form.email && form.email !== originalEmail && (
                    <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12, marginTop: 6, color: 'var(--accent-dk)' }}>
                      <input
                        type="checkbox"
                        checked={form.send_password_reset}
                        onChange={e => setField('send_password_reset', e.target.checked)}
                        style={{ width: 'auto', cursor: 'pointer' }}
                      />
                      Прати welcome мейл на новия адрес
                    </label>
                  )}
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'flex-end', paddingBottom: 2 }}>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={form.email_notifications}
                      onChange={e => setField('email_notifications', e.target.checked)}
                      style={{ width: 'auto', cursor: 'pointer' }}
                    />
                    Мейл при нова поръчка
                  </label>
                  {!form.email && form.email_notifications && (
                    <p style={{ fontSize: 11, color: 'var(--warn-dk)', marginTop: 4 }}>
                      ⚠ Добави мейл адрес за да работи нотификацията
                    </p>
                  )}
                </div>
              </div>
              <div>
                <label style={labelStyle}>
                  Линк за пренасочване (когато няма промокод)
                </label>
                <input
                  value={form.share_link_target}
                  onChange={e => setField('share_link_target', e.target.value)}
                  placeholder="https://realfood.bg/collections/protein или /collections/protein"
                />
                <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                  Само ако НЯМА промокод. Може да е пълен URL или path (напр. <code>/collections/protein</code>).
                  Ако оставиш празно → пренасочва към началната страница.
                </p>
              </div>

              <div>
                <label style={labelStyle}>📎 Договор (PDF, DOC/DOCX, JPG, PNG — макс 20 MB)</label>
                {!form.contract_url ? (
                  <label
                    style={{
                      display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
                      padding: '12px', border: '2px dashed var(--border)', borderRadius: 10,
                      cursor: contractUploading ? 'wait' : 'pointer',
                      background: 'var(--bg)', fontSize: 13, color: 'var(--muted)',
                    }}
                  >
                    {contractUploading ? '⟳ Качване...' : '📎 Прикачи договор'}
                    <input
                      type="file"
                      accept="application/pdf,application/msword,application/vnd.openxmlformats-officedocument.wordprocessingml.document,image/jpeg,image/png,image/webp"
                      onChange={e => e.target.files?.[0] && uploadContract(e.target.files[0])}
                      disabled={contractUploading}
                      style={{ display: 'none' }}
                    />
                  </label>
                ) : (
                  <div style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                    background: '#d1fae5', border: '1px solid #6ee7b7', borderRadius: 10,
                    fontSize: 13,
                  }}>
                    <span>✓</span>
                    <span style={{ flex: 1, minWidth: 0, color: '#065f46', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {form.contract_filename || 'договор'}
                    </span>
                    <a
                      href={form.contract_url} target="_blank" rel="noopener noreferrer"
                      style={{ fontSize: 11, color: '#065f46', fontWeight: 600 }}
                    >Виж</a>
                    <button
                      type="button"
                      onClick={() => { setField('contract_url', ''); setField('contract_filename', '') }}
                      style={{
                        background: 'none', border: 'none', color: '#dc2626',
                        cursor: 'pointer', fontSize: 14, padding: 0,
                      }}
                      aria-label="Премахни"
                    >✕</button>
                  </div>
                )}
              </div>

              <div>
                <label style={labelStyle}>Бележки / Допълнителна информация (само за admin)</label>
                <textarea
                  value={form.notes}
                  onChange={e => setField('notes', e.target.value)}
                  placeholder="Договор №, контакти, специални условия, история на работа..."
                  rows={4}
                  style={{ width: '100%', resize: 'vertical', fontFamily: 'inherit' }}
                />
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={form.exclude_from_leaderboard}
                    onChange={e => setField('exclude_from_leaderboard', e.target.checked)}
                    style={{ width: 'auto', cursor: 'pointer' }}
                  />
                  🚫 Изключи от класацията
                </label>
                <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                  Инфлуенсърът работи нормално, но не се показва в месечната класация (и при админ, и при инфлуенсърите).
                </p>
              </div>

              <div>
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                  <input
                    type="checkbox"
                    checked={form.can_request_products}
                    onChange={e => setField('can_request_products', e.target.checked)}
                    style={{ width: 'auto', cursor: 'pointer' }}
                  />
                  🎁 Безплатни продукти
                </label>
                <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                  Ако е изключено — може да заявява продукти само платено, с отстъпката от каталога (без безплатни бройки). Напр. партньори/козметици.
                </p>
              </div>

              {/* Показва се само след миграцията supabase/migration_always_free_products.sql */}
              {alwaysFreeAvailable && (
                <div>
                  <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13 }}>
                    <input
                      type="checkbox"
                      checked={form.always_free_products}
                      onChange={e => setField('always_free_products', e.target.checked)}
                      style={{ width: 'auto', cursor: 'pointer' }}
                    />
                    💚 Винаги безплатни продукти
                  </label>
                  <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                    Всяка заявена бройка е безплатна — без ограничение на бройките, без изчакване между заявките и без условие за поръчки/кликове. Има предимство пред „Безплатни продукти“ и отстъпката по-долу.
                  </p>
                </div>
              )}

              <div>
                <label style={labelStyle}>🏷 Отстъпка при заявка на продукти (%)</label>
                <input
                  type="number" min="0" max="100" step="1"
                  value={form.product_discount_pct}
                  onChange={e => setField('product_discount_pct', e.target.value)}
                  placeholder="празно = отстъпката от каталога"
                  style={{ maxWidth: 220 }}
                />
                <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                  Важи за платените бройки на всички продукти за този акаунт. Празно → процентът от каталога.
                </p>
              </div>

              {editId && allProducts.length > 0 && (
                <div>
                  <label style={labelStyle}>🎁 Достъпни продукти за заявка</label>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {allProducts.filter(p => p.is_global && p.active).length > 0 && (
                      <div style={{
                        background: 'var(--bg)', padding: '8px 10px', borderRadius: 6, fontSize: 12,
                      }}>
                        <strong>Глобални</strong> (достъпни на всички):{' '}
                        {allProducts.filter(p => p.is_global && p.active).map(p => p.name).join(', ')}
                      </div>
                    )}
                    {allProducts.filter(p => !p.is_global && p.active).length === 0 && (
                      <p style={{ fontSize: 11, color: 'var(--muted)', marginTop: 4 }}>
                        Няма индивидуални продукти. Добави такива в{' '}
                        <a href="/admin/request-products" style={{ color: 'var(--accent)' }}>🎁 Каталог</a> с „Индивидуално".
                      </p>
                    )}
                    {allProducts.filter(p => !p.is_global && p.active).map(p => (
                      <label key={p.id} style={{
                        display: 'flex', alignItems: 'center', gap: 10,
                        padding: '6px 10px', background: 'var(--bg)', borderRadius: 6,
                        fontSize: 13, cursor: 'pointer',
                      }}>
                        <input
                          type="checkbox"
                          checked={assignedProductIds.has(p.id)}
                          onChange={e => toggleProductAccess(p.id, e.target.checked)}
                          style={{ width: 'auto', cursor: 'pointer' }}
                        />
                        {p.image_url && (
                          <img src={p.image_url} alt={p.name}
                            style={{ width: 24, height: 24, borderRadius: 4, objectFit: 'cover' }} />
                        )}
                        <span style={{ flex: 1 }}>{p.name}</span>
                        <span style={{ color: 'var(--muted)', fontSize: 11 }}>
                          {p.request_interval_days}д · {p.free_quantity} безпл · -{p.paid_discount_pct}%
                        </span>
                      </label>
                    ))}
                  </div>
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, marginTop: 4 }}>
                <button type="submit" className="btn btn-primary" disabled={loading}>
                  {loading ? 'Запазване...' : editId ? 'Обнови' : '+ Добави'}
                </button>
                {editId && (
                  <button type="button" className="btn" onClick={() => { setEditId(null); setOriginalEmail(''); setForm(emptyForm); setMsg({}); setTab('list') }}>
                    Отказ
                  </button>
                )}
              </div>
            </form>
          </div>
        )}
      </section>
      </div>

      {/* Модал за създаване на липсващ код */}
      {codeModal && (
        <div
          role="dialog" aria-modal="true"
          onClick={e => { if (e.target === e.currentTarget) setCodeModal(null) }}
          style={{
            position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
          }}
        >
          <div className="card" style={{ width: '100%', maxWidth: 420 }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
              Създай кода в Shopify
            </h2>
            <p style={{ fontSize: 13, color: 'var(--muted)', marginBottom: 14 }}>
              {codeModal.inf.name} · <code>{codeModal.inf.promo_code}</code>
            </p>

            <label style={labelStyle}>Отстъпка за клиента (%)</label>
            <input
              type="number" min="0" max="100" step="1" autoFocus
              value={codeModal.percentage}
              onChange={e => setCodeModal(m => ({ ...m, percentage: e.target.value }))}
            />

            <label style={{ ...labelStyle, marginTop: 12 }}>Колекция (по избор)</label>
            <select
              value={codeModal.collection_id}
              onChange={e => setCodeModal(m => ({ ...m, collection_id: e.target.value }))}
            >
              <option value="">— Всички продукти —</option>
              {collections.map(c => <option key={c.id} value={c.id}>{c.title}</option>)}
            </select>

            <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
              <button className="btn btn-primary" onClick={createMissingCode} disabled={creatingCode}>
                {creatingCode ? 'Създаване…' : 'Създай кода'}
              </button>
              <button className="btn" onClick={() => setCodeModal(null)} disabled={creatingCode}>Отказ</button>
            </div>
          </div>
        </div>
      )}
      {boost.confirm && (
        <div
          role="dialog" aria-modal="true"
          onClick={e => { if (e.target === e.currentTarget && !boost.busy) setBoost(b => ({ ...b, confirm: false })) }}
          style={{
            position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
          }}
        >
          <div className="card" style={{ width: '100%', maxWidth: 480, maxHeight: '88vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 8 }}>Активен код за клиентите</h2>
            <div style={{ fontSize: 13, marginBottom: 12 }}>
              Сега: <strong>{boost.active ? '10% код (ИМЕ10)' : '5% код (основният)'}</strong>
            </div>
            {!boost.results && (
              <p style={{ fontSize: 12, color: 'var(--muted)', lineHeight: 1.5, marginBottom: 12 }}>
                {boost.active
                  ? 'Изключване: 10% кодовете се изключват в Shopify и вече не работят в количката. Инфлуенсърите и кратките им линкове минават на основния 5% код.'
                  : 'Включване: 10% кодовете се включват в Shopify. Инфлуенсърите виждат 10% кода в профила си, а кратките им линкове дават 10% кода. Основните 5% кодове продължават да работят.'}
                {' '}Поръчките и по двата кода се засичат както досега.
              </p>
            )}
            {boost.error && <div className="alert alert-error" style={{ marginBottom: 12 }}>{boost.error}</div>}
            {boost.results && (
              <div style={{ fontSize: 12, marginBottom: 12 }}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>
                  ✓ {boost.results.filter(r => r.ok).length} кода {boost.active ? 'включени' : 'изключени'} в Shopify
                </div>
                {boost.results.filter(r => !r.ok).map(r => (
                  <div key={r.code} style={{ color: '#991b1b' }}>✗ {r.name} · {r.code} — {r.error}</div>
                ))}
              </div>
            )}
            <div style={{ display: 'flex', gap: 8 }}>
              {!boost.results && (
                <button className="btn btn-primary" onClick={switchBoost} disabled={boost.busy}>
                  {boost.busy ? 'Обновявам Shopify…' : boost.active ? 'Изключи 10% → активен 5%' : 'Включи 10% код'}
                </button>
              )}
              <button className="btn" onClick={() => setBoost(b => ({ ...b, confirm: false, results: null }))} disabled={boost.busy}>
                {boost.results ? 'Затвори' : 'Отказ'}
              </button>
            </div>
          </div>
        </div>
      )}

      {upgrade && (
        <div
          role="dialog" aria-modal="true"
          onClick={e => { if (e.target === e.currentTarget && !upgrade.running) setUpgrade(null) }}
          style={{
            position: 'fixed', inset: 0, zIndex: 60, background: 'rgba(0,0,0,.5)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
          }}
        >
          <div className="card" style={{ width: '100%', maxWidth: 640, maxHeight: '88vh', overflowY: 'auto' }}>
            <h2 style={{ fontSize: 16, fontWeight: 700, marginBottom: 4 }}>
              {upgrade.pct}% кодове
            </h2>
            <p style={{ fontSize: 12, color: 'var(--muted)', marginBottom: 12, lineHeight: 1.5 }}>
              За всеки избран инфлуенсър се създава втори код в Shopify (напр. REALNETI5 → REALNETI{upgrade.pct}) — за
              същите продукти/колекции и със същите условия като основния, само с {upgrade.pct}% отстъпка.
              Основният код си остава и винаги е активен. {upgrade.pct}% кодът работи само докато е включен
              с бутона „Активен код“{upgrade.boostActive ? ' (сега е включен)' : ' — сега е изключен, затова новите кодове ще се създадат изключени'}.
              Поръчките и по двата кода се засичат към инфлуенсъра. Комисионната не се променя.
            </p>

            {upgrade.migrated === false && (
              <div style={{ fontSize: 12, padding: 10, borderRadius: 8, background: '#fef3c7', color: '#92400e', marginBottom: 12 }}>
                Първо пусни <code>supabase/migration_boost_code.sql</code> в Supabase (SQL Editor).
              </div>
            )}
            {upgrade.error && (
              <div style={{ fontSize: 12, padding: 10, borderRadius: 8, background: '#fee2e2', color: '#991b1b', marginBottom: 12 }}>
                {upgrade.error}
              </div>
            )}

            {upgrade.loading ? (
              <div style={{ fontSize: 13, color: 'var(--muted)', padding: '20px 0' }}>⟳ Проверявам кодовете в Shopify…</div>
            ) : upgrade.results ? (
              <table style={{ fontSize: 12, width: '100%' }}>
                <tbody>
                  {upgrade.results.map(r => (
                    <tr key={r.id}>
                      <td style={{ padding: '4px 6px' }}>{r.name}</td>
                      <td style={{ padding: '4px 6px' }}><code>{r.code}</code></td>
                      <td style={{ padding: '4px 6px', fontWeight: 600, color: r.status === 'done' ? '#166534' : '#991b1b' }}>
                        {r.status === 'done' ? `✓ ${r.next}` : `✗ ${UPGRADE_LABEL[r.status] || r.status}${r.reason ? ` — ${r.reason}` : ''}`}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table style={{ fontSize: 12, width: '100%' }}>
                <thead><tr>
                  <th style={{ width: 24 }}>
                    <input
                      type="checkbox"
                      checked={upgrade.rows.some(r => r.status === 'ready') && upgrade.rows.filter(r => r.status === 'ready').every(r => upgrade.selected.has(r.id))}
                      onChange={e => setUpgrade(u => ({ ...u, selected: new Set(e.target.checked ? u.rows.filter(r => r.status === 'ready').map(r => r.id) : []) }))}
                    />
                  </th>
                  <th>Инфлуенсър</th><th>Сега</th><th>Нов код</th><th>Бележка</th>
                </tr></thead>
                <tbody>
                  {upgrade.rows.map(r => (
                    <tr key={r.id} style={{ opacity: r.status === 'ready' || r.status === 'taken' ? 1 : 0.55 }}>
                      <td style={{ padding: '4px 6px' }}>
                        <input
                          type="checkbox"
                          disabled={!(r.status === 'ready' || (r.status === 'taken' && upgrade.custom?.[r.id]))}
                          checked={upgrade.selected.has(r.id)}
                          onChange={e => setUpgrade(u => {
                            const sel = new Set(u.selected)
                            e.target.checked ? sel.add(r.id) : sel.delete(r.id)
                            return { ...u, selected: sel }
                          })}
                        />
                      </td>
                      <td style={{ padding: '4px 6px' }}>{r.name}</td>
                      <td style={{ padding: '4px 6px' }}><code>{r.code}</code>{r.oldPct != null && <span style={{ color: 'var(--muted)' }}> · {r.oldPct}%</span>}</td>
                      <td style={{ padding: '4px 6px' }}>
                        {r.status === 'taken' ? (
                          // ИМЕ10 е зает → друго име по избор (напр. REALHAPPY10)
                          <input
                            value={upgrade.custom?.[r.id] || ''}
                            placeholder={`не ${r.next}`}
                            onChange={e => {
                              const v = e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g, '')
                              setUpgrade(u => {
                                const sel = new Set(u.selected)
                                v ? sel.add(r.id) : sel.delete(r.id)
                                return { ...u, custom: { ...(u.custom || {}), [r.id]: v }, selected: sel }
                              })
                            }}
                            style={{ width: 130, padding: '3px 6px', fontSize: 12, fontFamily: 'monospace' }}
                          />
                        ) : r.next ? <code>{r.next}</code> : '—'}
                      </td>
                      <td style={{ padding: '4px 6px', color: 'var(--muted)' }}>
                        {r.status === 'ready' ? '' : (UPGRADE_LABEL[r.status] || r.status)}{r.reason ? ` — ${r.reason}` : ''}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}

            <div style={{ display: 'flex', gap: 8, marginTop: 18 }}>
              {!upgrade.results && (
                <button
                  className="btn btn-primary"
                  onClick={runUpgrade}
                  disabled={upgrade.loading || upgrade.running || !upgrade.selected.size || upgrade.migrated === false}
                >
                  {upgrade.running ? 'Създавам…' : `Създай ${upgrade.selected.size} нови кода`}
                </button>
              )}
              <button className="btn" onClick={() => setUpgrade(null)} disabled={upgrade.running}>
                {upgrade.results ? 'Затвори' : 'Отказ'}
              </button>
            </div>
          </div>
        </div>
      )}
    </AdminShell>
  )
}

const UPGRADE_LABEL = {
  already:     'вече има този код',
  taken:       'този код вече съществува в Shopify — въведи друго име',
  missing:     'основният код го няма в Shopify',
  unsupported: 'не може автоматично',
  no_code:     'няма промокод',
  error:       'грешка',
}

const labelStyle = { fontSize: 12, fontWeight: 600, color: 'var(--muted)', display: 'block', marginBottom: 5 }
const actionBtnStyle = { padding: '4px 7px', fontSize: 13, minWidth: 0 }
