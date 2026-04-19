# Contributing to FortiLens

Katkılarınız için teşekkürler! FortiLens'e katkıda bulunmak için aşağıdaki adımları takip edin.

## Geliştirme Ortamı

### Gereksinimler
- Docker + Docker Compose V2
- Node.js 20+ (frontend development için)
- Python 3.11+ (backend development için)

### Setup

```bash
git clone https://github.com/fthyzc53/fortilens.git
cd fortilens
cp .env.example .env
# .env dosyasındaki şifreleri değiştir

docker compose up -d clickhouse redis
cd api && python -m venv venv && source venv/bin/activate
pip install -r requirements.txt
uvicorn app.main:app --reload

cd ../frontend
npm install
npm run dev
```

## Kod Standartları

### Python (Backend)
- PEP 8 uyumlu
- Type hints zorunlu (fonksiyon parametreleri ve dönüş tipleri)
- `logger.info/warning/error` (print değil)
- Docstring: kamu API'leri için

### TypeScript (Frontend)
- ESLint kurallarına uy (`npm run lint`)
- Optional chaining kullan (`?.`) null-safety için
- React hooks rules: `exhaustive-deps`
- Tailwind utility-first; inline style minimize

### Commit mesajları
Conventional Commits:
```
feat: yeni anomaly kuralı ekle (credential_stuffing)
fix: null-safety TrafficAnalysis sayfasında
docs: README güncelleme
refactor: anomaly.py modülerize
chore: dependency bumps
```

## Pull Request Süreci

1. Issue aç veya mevcut issue'ya comment bırak (duplicate çalışmayı önler)
2. Fork ve feature branch oluştur: `git checkout -b feat/my-feature`
3. Değişiklikleri yap, test et
4. Commit + push
5. PR aç:
   - Başlık: kısa, açıklayıcı
   - Açıklama: **ne / neden / nasıl test edildi**
   - İlgili issue numarasını bağla (`Closes #42`)

## Test

### Backend
```bash
cd api
pytest
```

### Frontend
```bash
cd frontend
npm run typecheck
npm run build  # build hata vermemeli
```

### Integration
```bash
docker compose up -d
python scripts/seed_demo.py
# http://localhost/ kontrol et
```

## Anomaly Kuralı Ekleme

Yeni bir anomaly detection rule eklemek için:

1. `api/app/services/anomaly.py` içinde `detect_<rule_name>(device_id)` fonksiyonu yaz
2. `run_detection()` içine çağrıyı ekle
3. Redis dedup fingerprint tanımla
4. Severity threshold'larını belirle (critical/high/medium/low)
5. Dashboard badge + anomaly type label ekle (`frontend/src/pages/LiveDashboard.tsx`)

## Parser Genişletme

Yeni FortiGate log tipi eklemek için:

1. `collector/parsers/fortigate.py` içinde `_extract_*` helper'larını genişlet
2. Test verisi ekle (`tests/fixtures/`)
3. ClickHouse `logs` tablosuna yeni kolon gerekiyorsa migration yaz

## Güvenlik

Güvenlik açığı bulduysanız **public issue açmayın**, bunun yerine:
- Email: security@fortilens.example (proje sahibi değiştirmeli)
- veya direkt [GitHub Security Advisory](https://github.com/fthyzc53/fortilens/security/advisories) üzerinden

Responsible disclosure uygulanır.

## Davranış Kuralları

Saygılı ve inklüzif bir topluluk hedefliyoruz. [Contributor Covenant](https://www.contributor-covenant.org/) standartlarını takip ediyoruz.

## Lisans

Kodunuz PR ile merge edildiğinde [MIT License](LICENSE) altında yayınlanır.
