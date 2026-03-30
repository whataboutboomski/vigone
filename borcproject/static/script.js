// ─── STATE ──────────────────────────────────────────────────────────────────
const MEMBERS = ['Ege', 'Eray', 'Ahmet'];
let currentUser = null;
let activeHistoryTab = 'all';
let cachedExpenses = [];
let cachedPayments = [];

// ─── UTILS ──────────────────────────────────────────────────────────────────
function formatCurrency(amount) {
  return new Intl.NumberFormat('tr-TR', { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(amount) + ' ₺';
}

function formatDate(dateStr) {
  const d = new Date(dateStr);
  return d.toLocaleDateString('tr-TR', { day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

function timeAgo(dateStr) {
  const d = new Date(dateStr);
  const now = new Date();
  const diff = Math.floor((now - d) / 1000);
  if (diff < 60) return 'Az önce';
  if (diff < 3600) return `${Math.floor(diff/60)} dk önce`;
  if (diff < 86400) return `${Math.floor(diff/3600)} sa önce`;
  if (diff < 604800) return `${Math.floor(diff/86400)} gün önce`;
  return formatDate(dateStr);
}

function personColor(name) {
  const map = { Ege: 'ege', Eray: 'eray', Ahmet: 'ahmet' };
  return map[name] || '';
}

function personEmoji(name) {
  const map = { Ege: '👑', Eray: '🔵', Ahmet: '🟠' };
  return map[name] || '⚪';
}

function showToast(msg, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `toast ${type}`;
  toast.textContent = msg;
  container.appendChild(toast);
  setTimeout(() => {
    toast.style.opacity = '0';
    toast.style.transition = 'opacity 0.3s';
    setTimeout(() => toast.remove(), 300);
  }, 3000);
}

// ─── API ─────────────────────────────────────────────────────────────────────
async function api(path, options = {}) {
  const res = await fetch(path, {
    headers: { 'Content-Type': 'application/json' },
    ...options
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data.error || 'Bir hata oluştu');
  return data;
}

// ─── LOGIN / AUTH ─────────────────────────────────────────────────────────────
function checkLogin() {
  const saved = localStorage.getItem('evkasi_user');
  if (saved && MEMBERS.includes(saved)) {
    doLogin(saved, false);
  }
  // login overlay zaten görünür, uygulama gizli — ekstra bir şey yapmaya gerek yok
}

function loginAs(name) {
  localStorage.setItem('evkasi_user', name);
  doLogin(name, true);
}

function doLogin(name, showWelcome) {
  currentUser = name;

  // Login ekranını gizle, uygulamayı göster
  const overlay = document.getElementById('login-overlay');
  const app = document.getElementById('app');
  overlay.classList.add('login-hidden');
  app.classList.remove('app-hidden');

  // Kullanıcı badge'i
  const colorMap = { Ege: 'var(--ege)', Eray: 'var(--eray)', Ahmet: 'var(--ahmet)' };
  document.getElementById('current-user-display').innerHTML =
    `<span class="user-dot" style="background:${colorMap[name]}"></span>${name}`;

  applyPermissions();
  refreshAll();

  if (showWelcome) showToast(`Hoş geldin, ${name}! ${personEmoji(name)}`);
}

function logout() {
  localStorage.removeItem('evkasi_user');
  currentUser = null;
  const overlay = document.getElementById('login-overlay');
  const app = document.getElementById('app');
  overlay.classList.remove('login-hidden');
  app.classList.add('app-hidden');
}

function applyPermissions() {
  const isAdmin = (currentUser === 'Ege');
  document.getElementById('btn-undo').style.display = isAdmin ? 'inline-flex' : 'none';
  const clearBtn = document.getElementById('btn-clear-history');
  if (clearBtn) clearBtn.style.display = isAdmin ? 'inline-flex' : 'none';
}

// ─── BALANCES ────────────────────────────────────────────────────────────────
async function renderBalances() {
  const container = document.getElementById('balance-grid');
  container.innerHTML = '<div class="list-empty">Hesaplanıyor...</div>';

  try {
    const balances = await api('/api/balances');
    const membersToRender = (currentUser === 'Ege') ? MEMBERS : [currentUser];

    if (currentUser !== 'Ege') {
      container.classList.add('single-card');
    } else {
      container.classList.remove('single-card');
    }

    container.innerHTML = membersToRender.map(member => {
      const owes = balances.filter(b => b.from === member);
      const owed = balances.filter(b => b.to === member);
      const isBigCard = (currentUser !== 'Ege');

      let debtHtml = '';
      if (owes.length === 0 && owed.length === 0) {
        debtHtml = `<div class="balance-clear" style="font-size:${isBigCard ? '1.1em' : '1em'}">
          ✓ Hesap tertemiz, kimseye borcun yok! 🎉
        </div>`;
      } else {
        owes.forEach(b => {
          debtHtml += `
            <div class="balance-debt-item" style="font-size:${isBigCard ? '1.05em' : '1em'}">
              <div>
                <div class="debt-label">➡️ Ödenecek: <strong class="debt-name">${b.to}</strong></div>
                <div class="debt-amount-owes">-${formatCurrency(b.amount)}</div>
              </div>
              <button class="btn btn-secondary btn-sm" onclick="event.stopPropagation(); settleDebt('${b.from}','${b.to}',${b.amount})">Ödedim ✓</button>
            </div>`;
        });
        owed.forEach(b => {
          debtHtml += `
            <div class="balance-debt-item" style="font-size:${isBigCard ? '1.05em' : '1em'}">
              <div>
                <div class="debt-label">⬅️ Alınacak: <strong class="debt-name">${b.from}</strong></div>
                <div class="debt-amount-owed">+${formatCurrency(b.amount)}</div>
              </div>
            </div>`;
        });
      }

      const cardStyle = isBigCard
        ? 'padding:2rem;border-radius:16px;background:linear-gradient(135deg,var(--surface2) 0%,#1a1a24 100%);border:2px solid var(--border);margin:0 auto;max-width:480px;width:100%;'
        : '';
      const titleStyle = isBigCard
        ? 'font-size:1.3em;margin-bottom:20px;'
        : 'font-weight:bold;margin-bottom:8px;';

      return `
        <div class="balance-card ${personColor(member)}" style="${cardStyle}cursor:pointer" onclick="showPersonDetails('${member}')">
          <div class="balance-name" style="${titleStyle}">
            <span class="dot"></span>${personEmoji(member)} ${isBigCard ? 'Senin Durumun' : member}
          </div>
          <div class="balance-debts">${debtHtml}</div>
        </div>`;
    }).join('');

  } catch (e) {
    container.innerHTML = `<div class="list-empty">Bakiyeler yüklenemedi</div>`;
  }
}

// ─── HISTORY (detaylı, sekmeli) ───────────────────────────────────────────────
async function renderHistory() {
  try {
    const [expenses, payments] = await Promise.all([
      api('/api/expenses'),
      api('/api/payments')
    ]);
    cachedExpenses = expenses;
    cachedPayments = payments;
    renderHistoryTab(activeHistoryTab);
  } catch (e) {
    ['all','expenses','payments'].forEach(t => {
      const el = document.getElementById(`history-${t}`);
      if (el) el.innerHTML = `<div class="list-empty">Yüklenemedi</div>`;
    });
  }
}

function renderHistoryTab(tab) {
  // Tüm panelleri gizle
  ['all','expenses','payments'].forEach(t => {
    document.getElementById(`history-${t}`).style.display = 'none';
  });
  document.getElementById(`history-${tab}`).style.display = 'block';

  // Sekme stillerini güncelle
  document.querySelectorAll('#history-tabs .tab').forEach(btn => {
    btn.classList.toggle('active', btn.dataset.htab === tab);
  });

  if (tab === 'expenses') {
    renderExpenseHistory();
  } else if (tab === 'payments') {
    renderPaymentHistory();
  } else {
    renderAllHistory();
  }
}

function switchHistoryTab(tab) {
  activeHistoryTab = tab;
  renderHistoryTab(tab);
}

function renderExpenseHistory() {
  const container = document.getElementById('history-expenses');
  if (cachedExpenses.length === 0) {
    container.innerHTML = `<div class="list-empty">Henüz harcama yok.</div>`;
    return;
  }

  // Toplam harcama
  const total = cachedExpenses.reduce((s, e) => s + e.amount, 0);
  const totalHtml = `
    <div class="history-summary">
      <span class="history-summary-label">Toplam Harcama</span>
      <span class="history-summary-value accent">${formatCurrency(total)}</span>
    </div>`;

  const itemsHtml = cachedExpenses.map(exp => {
    const tags = exp.participants.map(p =>
      `<span class="person-tag tag-${personColor(p.name)}">${p.name} (${formatCurrency(p.share)})</span>`
    ).join(' ');

    const deleteBtn = currentUser === 'Ege'
      ? `<button class="btn btn-danger" onclick="deleteExpense(${exp.id})">Sil</button>`
      : '';

    return `
      <div class="history-row expense-row" id="exp-${exp.id}">
        <div class="history-row-icon" style="background:var(--accent-glow)">🧾</div>
        <div class="history-row-body">
          <div class="history-row-title">${exp.description}</div>
          <div class="history-row-meta">
            <span class="person-tag tag-${personColor(exp.paid_by)}">💳 ${exp.paid_by} ödedi</span>
            ${tags}
          </div>
          <div class="history-row-date">${timeAgo(exp.created_at)} · ${formatDate(exp.created_at)}</div>
        </div>
        <div class="history-row-right">
          <div class="history-row-amount accent">${formatCurrency(exp.amount)}</div>
          ${deleteBtn}
        </div>
      </div>`;
  }).join('');

  container.innerHTML = totalHtml + itemsHtml;
}

function renderPaymentHistory() {
  const container = document.getElementById('history-payments');
  if (cachedPayments.length === 0) {
    container.innerHTML = `<div class="list-empty">Henüz ödeme kaydı yok.</div>`;
    return;
  }

  const total = cachedPayments.reduce((s, p) => s + p.amount, 0);
  const totalHtml = `
    <div class="history-summary">
      <span class="history-summary-label">Toplam Ödeme</span>
      <span class="history-summary-value green">${formatCurrency(total)}</span>
    </div>`;

  const itemsHtml = cachedPayments.map(pay => {
    const deleteBtn = currentUser === 'Ege'
      ? `<button class="btn btn-danger" onclick="deletePayment(${pay.id})">Sil</button>`
      : '';

    return `
      <div class="history-row payment-row" id="pay-${pay.id}">
        <div class="history-row-icon" style="background:var(--green-dim)">💸</div>
        <div class="history-row-body">
          <div class="history-row-title">
            <span class="person-tag tag-${personColor(pay.from_person)}">${pay.from_person}</span>
            <span class="arrow-sep">→</span>
            <span class="person-tag tag-${personColor(pay.to_person)}">${pay.to_person}</span>
          </div>
          <div class="history-row-meta">
            ${pay.note ? `<span class="note-chip">📝 ${pay.note}</span>` : '<span style="color:var(--text-muted);font-size:12px">Not eklenmemiş</span>'}
          </div>
          <div class="history-row-date">${timeAgo(pay.created_at)} · ${formatDate(pay.created_at)}</div>
        </div>
        <div class="history-row-right">
          <div class="history-row-amount green">${formatCurrency(pay.amount)}</div>
          ${deleteBtn}
        </div>
      </div>`;
  }).join('');

  container.innerHTML = totalHtml + itemsHtml;
}

function renderAllHistory() {
  const container = document.getElementById('history-all');

  // Harcamaları ve ödemeleri birleştir, tarihe göre sırala
  const allItems = [
    ...cachedExpenses.map(e => ({ ...e, _type: 'expense', _date: new Date(e.created_at) })),
    ...cachedPayments.map(p => ({ ...p, _type: 'payment', _date: new Date(p.created_at) }))
  ].sort((a, b) => b._date - a._date);

  if (allItems.length === 0) {
    container.innerHTML = `<div class="list-empty">Henüz kayıt yok. İlk harcamayı ekle!</div>`;
    return;
  }

  // Özet satırı
  const totalExp = cachedExpenses.reduce((s, e) => s + e.amount, 0);
  const totalPay = cachedPayments.reduce((s, p) => s + p.amount, 0);
  const summaryHtml = `
    <div class="history-summary multi">
      <div>
        <span class="history-summary-label">🧾 Harcamalar</span>
        <span class="history-summary-value accent">${formatCurrency(totalExp)}</span>
      </div>
      <div class="summary-divider"></div>
      <div>
        <span class="history-summary-label">💸 Ödemeler</span>
        <span class="history-summary-value green">${formatCurrency(totalPay)}</span>
      </div>
    </div>`;

  const itemsHtml = allItems.map(item => {
    if (item._type === 'expense') {
      const tags = item.participants.map(p =>
        `<span class="person-tag tag-${personColor(p.name)}">${p.name} (${formatCurrency(p.share)})</span>`
      ).join(' ');
      const deleteBtn = currentUser === 'Ege'
        ? `<button class="btn btn-danger" onclick="deleteExpense(${item.id})">Sil</button>` : '';
      return `
        <div class="history-row expense-row" id="exp-${item.id}">
          <div class="history-row-icon" style="background:var(--accent-glow)">🧾</div>
          <div class="history-row-body">
            <div class="history-row-title">${item.description}</div>
            <div class="history-row-meta">
              <span class="person-tag tag-${personColor(item.paid_by)}">💳 ${item.paid_by} ödedi</span>
              ${tags}
            </div>
            <div class="history-row-date">${timeAgo(item.created_at)} · ${formatDate(item.created_at)}</div>
          </div>
          <div class="history-row-right">
            <div class="history-row-amount accent">${formatCurrency(item.amount)}</div>
            ${deleteBtn}
          </div>
        </div>`;
    } else {
      const deleteBtn = currentUser === 'Ege'
        ? `<button class="btn btn-danger" onclick="deletePayment(${item.id})">Sil</button>` : '';
      return `
        <div class="history-row payment-row" id="pay-${item.id}">
          <div class="history-row-icon" style="background:var(--green-dim)">💸</div>
          <div class="history-row-body">
            <div class="history-row-title">
              <span class="person-tag tag-${personColor(item.from_person)}">${item.from_person}</span>
              <span class="arrow-sep">→</span>
              <span class="person-tag tag-${personColor(item.to_person)}">${item.to_person}</span>
            </div>
            <div class="history-row-meta">
              ${item.note ? `<span class="note-chip">📝 ${item.note}</span>` : '<span style="color:var(--text-muted);font-size:12px">Not eklenmemiş</span>'}
            </div>
            <div class="history-row-date">${timeAgo(item.created_at)} · ${formatDate(item.created_at)}</div>
          </div>
          <div class="history-row-right">
            <div class="history-row-amount green">${formatCurrency(item.amount)}</div>
            ${deleteBtn}
          </div>
        </div>`;
    }
  }).join('');

  container.innerHTML = summaryHtml + itemsHtml;
}

// ─── REFRESH ─────────────────────────────────────────────────────────────────
async function refreshAll() {
  await Promise.all([renderBalances(), renderHistory()]);
}

// ─── SETTLE DEBT ─────────────────────────────────────────────────────────────
async function settleDebt(from, to, amount) {
  try {
    await api('/api/payments', {
      method: 'POST',
      body: JSON.stringify({ from_person: from, to_person: to, amount, note: 'Borç kapatma' })
    });
    await refreshAll();
    showToast(`${from} → ${to}: ${formatCurrency(amount)} ödendi ✓`);
  } catch (e) {
    showToast(e.message, 'error');
  }
}

// ─── EXPENSE CRUD ─────────────────────────────────────────────────────────────
function openExpenseModal() {
  document.getElementById('expense-modal').classList.add('open');
  document.getElementById('exp-desc').focus();
}

function closeExpenseModal() {
  document.getElementById('expense-modal').classList.remove('open');
  document.getElementById('expense-form').reset();
  updateCheckboxStyles();
}

function updateCheckboxStyles() {
  document.querySelectorAll('.checkbox-label').forEach(label => {
    const cb = label.querySelector('input[type="checkbox"]');
    const name = cb.value;
    label.classList.remove('checked-ege', 'checked-eray', 'checked-ahmet');
    if (cb.checked) label.classList.add(`checked-${personColor(name)}`);
  });
}

async function submitExpense() {
  const description = document.getElementById('exp-desc').value.trim();
  const amount = parseFloat(document.getElementById('exp-amount').value);
  const paid_by = document.getElementById('exp-paid-by').value;
  const participants = Array.from(document.querySelectorAll('.participant-cb:checked')).map(cb => cb.value);

  if (!description) return showToast('Açıklama girin', 'error');
  if (!amount || amount <= 0) return showToast('Geçerli bir tutar girin', 'error');
  if (!paid_by) return showToast('Ödeyeni seçin', 'error');
  if (participants.length === 0) return showToast('En az bir katılımcı seçin', 'error');

  try {
    await api('/api/expenses', {
      method: 'POST',
      body: JSON.stringify({ description, amount, paid_by, participants })
    });
    closeExpenseModal();
    await refreshAll();
    showToast('Harcama eklendi ✓');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function deleteExpense(id) {
  if (!confirm('Bu harcamayı silmek istiyor musun?')) return;
  try {
    await api(`/api/expenses/${id}`, { method: 'DELETE' });
    await refreshAll();
    showToast('Harcama silindi');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

// ─── PAYMENT CRUD ─────────────────────────────────────────────────────────────
function openPaymentModal() {
  document.getElementById('payment-modal').classList.add('open');
}

function closePaymentModal() {
  document.getElementById('payment-modal').classList.remove('open');
  document.getElementById('payment-form').reset();
}

async function submitPayment() {
  const from_person = document.getElementById('pay-from').value;
  const to_person   = document.getElementById('pay-to').value;
  const amount      = parseFloat(document.getElementById('pay-amount').value);
  const note        = document.getElementById('pay-note').value.trim();

  if (!from_person || !to_person) return showToast('Kişileri seçin', 'error');
  if (from_person === to_person) return showToast('Aynı kişiyi seçemezsiniz', 'error');
  if (!amount || amount <= 0) return showToast('Geçerli bir tutar girin', 'error');

  try {
    await api('/api/payments', {
      method: 'POST',
      body: JSON.stringify({ from_person, to_person, amount, note })
    });
    closePaymentModal();
    await refreshAll();
    showToast('Ödeme kaydedildi ✓');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

async function deletePayment(id) {
  if (!confirm('Bu ödemeyi silmek istiyor musun?')) return;
  try {
    await api(`/api/payments/${id}`, { method: 'DELETE' });
    await refreshAll();
    showToast('Ödeme silindi');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

// ─── UNDO ─────────────────────────────────────────────────────────────────────
async function undoLast() {
  try {
    const res = await api('/api/undo', { method: 'POST' });
    await refreshAll();
    showToast('Geri alındı: ' + res.message, 'info');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

// ─── CLEAR HISTORY ────────────────────────────────────────────────────────────
async function clearHistory() {
  if (!confirm('Tüm geçmiş logunu temizlemek istiyor musun? Harcamalar ve ödemeler silinmez.')) return;
  try {
    await api('/api/history', { method: 'DELETE' });
    // history logunu temizleme sadece action_log tablosunu etkiler,
    // expenses/payments verileri kalır — sadece renderHistory'yi çağır
    await refreshAll();
    showToast('Geçmiş temizlendi 🧹');
  } catch (e) {
    showToast(e.message, 'error');
  }
}

// ─── KİŞİ MODAL ───────────────────────────────────────────────────────────────
function closePersonModal() {
  document.getElementById('person-modal').classList.remove('open');
}

async function showPersonDetails(memberName) {
  document.getElementById('person-modal-title').innerHTML = `${personEmoji(memberName)} ${memberName} Kasa Ekstresi`;
  document.getElementById('person-modal').classList.add('open');
  const container = document.getElementById('person-activity-list');
  container.innerHTML = '<div class="list-empty">Yükleniyor...</div>';

  try {
    const allItems = [
      ...cachedExpenses
        .filter(exp => exp.paid_by === memberName || exp.participants.some(p => p.name === memberName))
        .map(exp => {
          const isPayer = exp.paid_by === memberName;
          const share = exp.participants.find(p => p.name === memberName)?.share || 0;
          return {
            _date: new Date(exp.created_at),
            icon: '🧾',
            title: exp.description,
            detail: isPayer
              ? `💳 Sen ödedin · ${exp.participants.map(p => p.name).join(', ')} dahil`
              : `💳 ${exp.paid_by} ödedi · Senin payın: ${formatCurrency(share)}`,
            amount: isPayer ? exp.amount : share,
            sign: isPayer ? '+' : '-',
            color: isPayer ? 'var(--green)' : 'var(--red)',
            date: exp.created_at
          };
        }),
      ...cachedPayments
        .filter(p => p.from_person === memberName || p.to_person === memberName)
        .map(pay => {
          const isSender = pay.from_person === memberName;
          return {
            _date: new Date(pay.created_at),
            icon: isSender ? '💸' : '🤑',
            title: isSender ? `${pay.to_person}'e ödeme` : `${pay.from_person}'den tahsilat`,
            detail: pay.note || (isSender ? 'Borç ödemesi' : 'Borç tahsilatı'),
            amount: pay.amount,
            sign: isSender ? '-' : '+',
            color: isSender ? 'var(--red)' : 'var(--green)',
            date: pay.created_at
          };
        })
    ].sort((a, b) => b._date - a._date);

    if (allItems.length === 0) {
      container.innerHTML = `<div class="list-empty">Henüz bir kasa hareketi yok.</div>`;
      return;
    }

    container.innerHTML = allItems.map(act => `
      <div class="history-row" style="border-left:3px solid ${act.color};padding-left:14px;margin-bottom:10px;">
        <div class="history-row-icon" style="background:transparent;font-size:20px">${act.icon}</div>
        <div class="history-row-body">
          <div class="history-row-title">${act.title}</div>
          <div class="history-row-meta" style="font-size:12px;color:var(--text-muted)">${act.detail}</div>
          <div class="history-row-date">${timeAgo(act.date)} · ${formatDate(act.date)}</div>
        </div>
        <div class="history-row-right">
          <div style="color:${act.color};font-family:'DM Mono',monospace;font-weight:600;font-size:14px">${act.sign}${formatCurrency(act.amount)}</div>
        </div>
      </div>`).join('');
  } catch (e) {
    container.innerHTML = `<div class="list-empty" style="color:var(--red)">Yüklenemedi!</div>`;
  }
}

// ─── INIT ─────────────────────────────────────────────────────────────────────
document.addEventListener('DOMContentLoaded', () => {
  checkLogin();

  document.querySelectorAll('.modal-overlay').forEach(overlay => {
    overlay.addEventListener('click', e => {
      if (e.target === overlay) overlay.classList.remove('open');
    });
  });

  document.querySelectorAll('.participant-cb').forEach(cb => {
    cb.addEventListener('change', updateCheckboxStyles);
  });
});
