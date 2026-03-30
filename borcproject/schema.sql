-- Ev Arkadaşı Borç Takip Sistemi - Güçlendirilmiş Veritabanı Şeması

CREATE TABLE IF NOT EXISTS expenses (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    description TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount > 0), -- Harcama tutarı 0 veya negatif Olamaz
    paid_by TEXT NOT NULL,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS expense_participants (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    expense_id INTEGER NOT NULL,
    participant TEXT NOT NULL,
    share REAL NOT NULL CHECK (share > 0), -- Paylaşılan tutar 0 veya negatif olamaz
    FOREIGN KEY (expense_id) REFERENCES expenses(id) ON DELETE CASCADE,
    UNIQUE(expense_id, participant) -- AYNI harcamaya AYNI kişiyi iki kere eklemeyi engeller (Çift hesaplamayı çözer)
);

CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    from_person TEXT NOT NULL,
    to_person TEXT NOT NULL,
    amount REAL NOT NULL CHECK (amount > 0), -- Ödeme tutarı negatif olamaz
    note TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    CHECK (from_person != to_person) -- İnsanların KENDİ KENDİNE ödeme yapmasını engeller
);

CREATE TABLE IF NOT EXISTS action_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    action_type TEXT NOT NULL,
    reference_id INTEGER,
    description TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- Performans ve Hızlandırma İçin İndeksler (Veri çoğaldıkça uygulamanın kasmasını engeller)
CREATE INDEX IF NOT EXISTS idx_expense_participants_expense_id ON expense_participants(expense_id);
CREATE INDEX IF NOT EXISTS idx_payments_persons ON payments(from_person, to_person);
CREATE INDEX IF NOT EXISTS idx_expenses_created_at ON expenses(created_at DESC);