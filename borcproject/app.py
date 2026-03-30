from flask import Flask, request, jsonify, send_from_directory
import sqlite3
import os

app = Flask(__name__, static_folder='static')
DB_PATH = 'expenses.db'
MEMBERS = ['Ege', 'Eray', 'Ahmet']


def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def init_db():
    with open('schema.sql', 'r') as f:
        sql = f.read()
    conn = get_db()
    conn.executescript(sql)
    conn.commit()
    conn.close()


# ── Statik dosyaları sun ──────────────────────────────────────────────────────

@app.route('/')
def index():
    # send_from_directory yerine render_template kullanacağız
    from flask import render_template
    return render_template('index.html')


@app.route('/static/<path:filename>')
def static_files(filename):
    return send_from_directory('static', filename)


# ── Harcamalar ────────────────────────────────────────────────────────────────

@app.route('/api/expenses', methods=['GET'])
def get_expenses():
    conn = get_db()
    expenses = conn.execute(
        'SELECT * FROM expenses ORDER BY created_at DESC'
    ).fetchall()

    result = []
    for exp in expenses:
        participants = conn.execute(
            'SELECT participant, share FROM expense_participants WHERE expense_id = ?',
            (exp['id'],)
        ).fetchall()
        result.append({
            'id': exp['id'],
            'description': exp['description'],
            'amount': exp['amount'],
            'paid_by': exp['paid_by'],
            'created_at': exp['created_at'],
            'participants': [{'name': p['participant'], 'share': p['share']} for p in participants]
        })
    conn.close()
    return jsonify(result)


@app.route('/api/expenses', methods=['POST'])
def add_expense():
    data = request.json
    description = data.get('description', '').strip()
    amount = float(data.get('amount', 0))
    paid_by = data.get('paid_by', '')
    participants = data.get('participants', [])  # liste: ['Ege', 'Eray']

    if not description or amount <= 0 or paid_by not in MEMBERS or not participants:
        return jsonify({'error': 'Geçersiz veri'}), 400

    share = round(amount / len(participants), 2)

    conn = get_db()
    cur = conn.execute(
        'INSERT INTO expenses (description, amount, paid_by) VALUES (?, ?, ?)',
        (description, amount, paid_by)
    )
    expense_id = cur.lastrowid

    for person in participants:
        conn.execute(
            'INSERT INTO expense_participants (expense_id, participant, share) VALUES (?, ?, ?)',
            (expense_id, person, share)
        )

    conn.execute(
        'INSERT INTO action_log (action_type, reference_id, description) VALUES (?, ?, ?)',
        ('add_expense', expense_id, f'{paid_by} tarafından "{description}" harcaması eklendi ({amount:.2f} ₺)')
    )
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'id': expense_id})


@app.route('/api/expenses/<int:expense_id>', methods=['DELETE'])
def delete_expense(expense_id):
    conn = get_db()
    exp = conn.execute('SELECT * FROM expenses WHERE id = ?', (expense_id,)).fetchone()
    if not exp:
        conn.close()
        return jsonify({'error': 'Harcama bulunamadı'}), 404

    conn.execute(
        'INSERT INTO action_log (action_type, reference_id, description) VALUES (?, ?, ?)',
        ('delete_expense', expense_id, f'"{exp["description"]}" harcaması silindi')
    )
    
    # EKLENEN KISIM: Harcamayı silmeden önce o harcamaya ait katılımcıları sil
    conn.execute('DELETE FROM expense_participants WHERE expense_id = ?', (expense_id,))
    
    # Şimdi ana harcamayı güvenle silebiliriz
    conn.execute('DELETE FROM expenses WHERE id = ?', (expense_id,))
    
    conn.commit()
    conn.close()
    return jsonify({'success': True})


# ── Ödemeler ─────────────────────────────────────────────────────────────────

@app.route('/api/payments', methods=['GET'])
def get_payments():
    conn = get_db()
    payments = conn.execute(
        'SELECT * FROM payments ORDER BY created_at DESC'
    ).fetchall()
    conn.close()
    return jsonify([dict(p) for p in payments])


@app.route('/api/payments', methods=['POST'])
def add_payment():
    data = request.json
    from_person = data.get('from_person', '')
    to_person = data.get('to_person', '')
    amount = float(data.get('amount', 0))
    note = data.get('note', '').strip()

    if from_person not in MEMBERS or to_person not in MEMBERS or from_person == to_person or amount <= 0:
        return jsonify({'error': 'Geçersiz ödeme verisi'}), 400

    conn = get_db()
    cur = conn.execute(
        'INSERT INTO payments (from_person, to_person, amount, note) VALUES (?, ?, ?, ?)',
        (from_person, to_person, amount, note)
    )
    payment_id = cur.lastrowid
    conn.execute(
        'INSERT INTO action_log (action_type, reference_id, description) VALUES (?, ?, ?)',
        ('add_payment', payment_id, f'{from_person} → {to_person}: {amount:.2f} ₺ ödeme kaydedildi')
    )
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'id': payment_id})


@app.route('/api/payments/<int:payment_id>', methods=['DELETE'])
def delete_payment(payment_id):
    conn = get_db()
    pay = conn.execute('SELECT * FROM payments WHERE id = ?', (payment_id,)).fetchone()
    if not pay:
        conn.close()
        return jsonify({'error': 'Ödeme bulunamadı'}), 404

    conn.execute(
        'INSERT INTO action_log (action_type, reference_id, description) VALUES (?, ?, ?)',
        ('delete_payment', payment_id, f'{pay["from_person"]} → {pay["to_person"]}: {pay["amount"]:.2f} ₺ ödeme silindi')
    )
    conn.execute('DELETE FROM payments WHERE id = ?', (payment_id,))
    conn.commit()
    conn.close()
    return jsonify({'success': True})


# ── Borç Hesabı ───────────────────────────────────────────────────────────────

@app.route('/api/balances', methods=['GET'])
def get_balances():
    conn = get_db()

    # 1. Herkesin net bakiyesini tut (Pozitif = Alacaklı, Negatif = Borçlu)
    net_balances = {m: 0.0 for m in MEMBERS}

    # 2. Harcamaları hesapla
    expenses = conn.execute('SELECT * FROM expenses').fetchall()
    for exp in expenses:
        paid_by = exp['paid_by']
        participants = conn.execute(
            'SELECT participant, share FROM expense_participants WHERE expense_id = ?',
            (exp['id'],)
        ).fetchall()
        
        for p in participants:
            person = p['participant']
            share = p['share']
            # Tüketenin bakiyesi düşer (eksiye gider)
            net_balances[person] -= share
            # Ödeyenin bakiyesi artar (artıya gider)
            net_balances[paid_by] += share

    # 3. Ödemeleri (Payments) hesapla
    payments = conn.execute('SELECT * FROM payments').fetchall()
    for pay in payments:
        frm = pay['from_person']
        to = pay['to_person']
        amount = pay['amount']
        
        # Parayı gönderenin bakiyesi artar (borcunu ödediği için sıfıra yaklaşır)
        net_balances[frm] += amount
        # Parayı alanın bakiyesi düşer (alacağını tahsil ettiği için sıfıra yaklaşır)
        net_balances[to] -= amount

    # 4. Borçluları ve Alacaklıları Eşleştir
    debtors = []
    creditors = []
    
    for person, balance in net_balances.items():
        if balance < -0.01:
            debtors.append({'name': person, 'amount': abs(balance)})
        elif balance > 0.01:
            creditors.append({'name': person, 'amount': balance})

    # 5. En kısa yoldan eşleştirme algoritması
    result = []
    i, j = 0, 0
    while i < len(debtors) and j < len(creditors):
        debtor = debtors[i]
        creditor = creditors[j]

        # Ödenecek miktar: Borç ve alacak miktarından küçük olan kadardır
        settle_amount = min(debtor['amount'], creditor['amount'])

        result.append({
            'from': debtor['name'],
            'to': creditor['name'],
            'amount': round(settle_amount, 2)
        })

        debtor['amount'] -= settle_amount
        creditor['amount'] -= settle_amount

        if debtor['amount'] < 0.01:
            i += 1
        if creditor['amount'] < 0.01:
            j += 1

    conn.close()
    return jsonify(result)


# ── İşlem Geçmişi & Geri Al ──────────────────────────────────────────────────

@app.route('/api/history', methods=['GET'])
def get_history():
    conn = get_db()
    logs = conn.execute(
        'SELECT * FROM action_log ORDER BY created_at DESC LIMIT 30'
    ).fetchall()
    conn.close()
    return jsonify([dict(l) for l in logs])

@app.route('/api/history', methods=['DELETE'])
def clear_history():
    conn = get_db()
    conn.execute('DELETE FROM action_log')
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'message': 'Geçmiş temizlendi'})


@app.route('/api/undo', methods=['POST'])
def undo_last():
    conn = get_db()
    # Son geri alınabilir işlemi bul (add türünde olanlar geri alınabilir)
    last = conn.execute(
        "SELECT * FROM action_log WHERE action_type IN ('add_expense','add_payment') ORDER BY created_at DESC LIMIT 1"
    ).fetchone()

    if not last:
        conn.close()
        return jsonify({'error': 'Geri alınacak işlem yok'}), 404

    action_type = last['action_type']
    ref_id = last['reference_id']

    if action_type == 'add_expense':
        # EKLENEN KISIM: Geri alma işleminde de önce katılımcıları temizle
        conn.execute('DELETE FROM expense_participants WHERE expense_id = ?', (ref_id,))
        conn.execute('DELETE FROM expenses WHERE id = ?', (ref_id,))
        msg = f'Harcama geri alındı: {last["description"]}'
    elif action_type == 'add_payment':
        conn.execute('DELETE FROM payments WHERE id = ?', (ref_id,))
        msg = f'Ödeme geri alındı: {last["description"]}'
    else:
        conn.close()
        return jsonify({'error': 'Bu işlem geri alınamaz'}), 400

    # Log kaydını sil
    conn.execute('DELETE FROM action_log WHERE id = ?', (last['id'],))
    conn.commit()
    conn.close()
    return jsonify({'success': True, 'message': msg})


if __name__ == '__main__':
    init_db()
    print("🏠 Ev Arkadaşı Borç Takip Sistemi başlatılıyor...")
    print("📍 http://localhost:5000 adresini tarayıcında aç")
    app.run(debug=True, port=5000)
