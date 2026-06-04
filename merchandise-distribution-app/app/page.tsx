'use client';

import { useState, useRef, useEffect } from 'react';
import { useToast } from '@/hooks/use-toast';

interface RedeemResult {
  nik: string;
  nama: string;
  departemen: string;
  prize_name: string;
  redeemed_at: string;
}

interface RedeemHistoryEntry {
  nik: string;
  employee_name: string | null;
  departemen: string;
  prize_name: string;
  rfid_code: string | null;
  redeemed_at: string;
}

const REVEAL_DELAY_MS = 1300;
const SURPRISE_CLOSE_DELAY_MS = 260;
const CSV_DELIMITER = ';';

const formatJakartaDateTime = (value: string | Date) => {
  const date = value instanceof Date ? value : new Date(value);

  if (Number.isNaN(date.getTime())) {
    return '';
  }

  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'Asia/Jakarta',
  }).format(date);
};

const escapeCsvCell = (value: unknown) => {
  const cell = value === null || value === undefined ? '' : String(value);
  return `"${cell.replace(/"/g, '""')}"`;
};

const buildCsvLine = (cells: unknown[]) => {
  return cells.map(escapeCsvCell).join(CSV_DELIMITER);
};

export default function Page() {
  const { toast } = useToast();
  const [nik, setNik] = useState('');
  const [idCardCode, setIdCardCode] = useState('');
  const [idCardMessage, setIdCardMessage] = useState('');
  const [isLookingUpCard, setIsLookingUpCard] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState('');
  const [showReveal, setShowReveal] = useState(false);
  const [result, setResult] = useState<RedeemResult | null>(null);
  const [showSurprise, setShowSurprise] = useState(false);
  const nikInputRef = useRef<HTMLInputElement>(null);
  const idCardRef = useRef<HTMLInputElement>(null);
  const idCardLookupTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);

  // Audio context initialization
  useEffect(() => {
    const handleUserInteraction = async () => {
      if (!audioContextRef.current) {
        const AudioContextClass = (window as any).AudioContext || (window as any).webkitAudioContext;
        if (AudioContextClass) {
          const audioContext = new AudioContextClass();
          audioContextRef.current = audioContext;
          if (audioContext.state === 'suspended') {
            try {
              await audioContext.resume();
            } catch (e) {
              console.log('[v0] Audio context resume failed:', e);
            }
          }
        }
      }
    };

    window.addEventListener('click', handleUserInteraction);
    return () => window.removeEventListener('click', handleUserInteraction);
  }, []);

  useEffect(() => {
    return () => {
      if (idCardLookupTimerRef.current) {
        clearTimeout(idCardLookupTimerRef.current);
      }
    };
  }, []);

  const normalizeNik = (rawNik: string) => {
    return rawNik.replace(/\D/g, '');
  };

  const normalizeIdCard = (rawIdCard: string) => {
    return rawIdCard.trim();
  };

  const lookupIdCard = async (rawIdCard: string) => {
    const normalizedIdCard = normalizeIdCard(rawIdCard);

    if (!normalizedIdCard) {
      setIdCardMessage('');
      return;
    }

    setIsLookingUpCard(true);

    try {
      const res = await fetch('/api/id-card/lookup', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id_card_code: normalizedIdCard }),
      });
      const data = await res.json();

      if (data.success) {
        setNik(data.data.nik);
        setIdCardMessage(`ID card terpairing: ${data.data.nik} - ${data.data.nama}`);

        if (data.data.already_redeemed) {
          setErrorMessage('NIK dari ID card ini sudah pernah redeem.');
        } else {
          setErrorMessage('');
        }
        return;
      }

      if (res.status === 404) {
        setIdCardMessage('ID card belum dipairing. Isi NIK lalu Submit untuk menyimpan pairing.');
        return;
      }

      setIdCardMessage('');
      setErrorMessage(data.message || 'Gagal membaca ID card.');
    } catch (error) {
      console.error('[v0] ID card lookup error:', error);
      setIdCardMessage('');
      setErrorMessage('Gagal membaca pairing ID card.');
    } finally {
      setIsLookingUpCard(false);
    }
  };

  const handleIdCardChange = (value: string) => {
    const cleanValue = value.trim();
    setIdCardCode(cleanValue);
    setIdCardMessage('');

    if (idCardLookupTimerRef.current) {
      clearTimeout(idCardLookupTimerRef.current);
    }

    if (cleanValue.length >= 4) {
      idCardLookupTimerRef.current = setTimeout(() => {
        lookupIdCard(cleanValue);
      }, 250);
    }
  };

  const playRevealSound = () => {
    const ctx = audioContextRef.current;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime + 0.01;
    const notes = [330, 392, 494, 659];
    const SOUND_GAIN_MULTIPLIER = 1.9;

    notes.forEach((note, index) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const outputGain = Math.min(0.06 * SOUND_GAIN_MULTIPLIER, 0.22);

      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(note, now + index * 0.1);
      gain.gain.setValueAtTime(0.0001, now + index * 0.1);
      gain.gain.exponentialRampToValueAtTime(outputGain, now + index * 0.1 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + index * 0.1 + 0.17);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(now + index * 0.1);
      osc.stop(now + index * 0.1 + 0.2);
    });
  };

  const playSurpriseSound = () => {
    const ctx = audioContextRef.current;
    if (!ctx || ctx.state !== 'running') return;

    const now = ctx.currentTime + 0.02;
    const notes = [523.25, 659.25, 783.99, 1046.5, 1174.66, 1318.51];
    const SOUND_GAIN_MULTIPLIER = 1.9;

    notes.forEach((note, index) => {
      const noteTime = now + index * 0.075;

      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      const outputGain = Math.min(0.07 * SOUND_GAIN_MULTIPLIER, 0.22);

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(note, noteTime);
      gain.gain.setValueAtTime(0.0001, noteTime);
      gain.gain.exponentialRampToValueAtTime(outputGain, noteTime + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, noteTime + 0.24);

      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(noteTime);
      osc.stop(noteTime + 0.27);
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMessage('');

    const normalizedNik = normalizeNik(nik.trim());
    const normalizedIdCard = normalizeIdCard(idCardCode);

    if (!/^\d{6,20}$/.test(normalizedNik)) {
      setErrorMessage('NIK harus berupa angka 6-20 digit.');
      return;
    }

    setIsSubmitting(true);

    try {
      // First validate
      const validateRes = await fetch('/api/employee/validate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nik: normalizedNik }),
      });

      const validateData = await validateRes.json();

      if (!validateData.success) {
        setErrorMessage(validateData.message);
        setIsSubmitting(false);
        return;
      }

      // Show reveal animation
      setShowReveal(true);
      playRevealSound();

      // Wait for reveal animation
      await new Promise((resolve) => setTimeout(resolve, REVEAL_DELAY_MS));

      // Call redeem API with optional prize_rfid
      const redeemRes = await fetch('/api/redeem', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ 
          nik: normalizedNik,
          id_card_code: normalizedIdCard || undefined
        }),
      });

      const redeemData = await redeemRes.json();

      if (!redeemData.success) {
        setErrorMessage(redeemData.message);
        setShowReveal(false);
        setIsSubmitting(false);
        return;
      }

      setShowReveal(false);
      setResult(redeemData.data);
      setShowSurprise(true);
      playSurpriseSound();

      toast({
        title: 'Berhasil!',
        description: `${redeemData.data.nama} mendapatkan ${redeemData.data.prize_name}`,
      });

      if (normalizedIdCard) {
        setIdCardMessage('Pairing ID card tersimpan.');
      }
    } catch (error) {
      console.error('[v0] Submit error:', error);
      setErrorMessage('Terjadi kesalahan, silakan coba lagi.');
    } finally {
      setShowReveal(false);
      setIsSubmitting(false);
    }
  };

  const handleExport = async () => {
    try {
      const res = await fetch('/api/redeem-history');
      const data = await res.json();

      if (!data.success || data.data.length === 0) {
        setErrorMessage('Belum ada data history untuk diekspor.');
        return;
      }

      const exportedAt = new Date();
      const headers = [
        'No',
        'NIK',
        'Nama Karyawan',
        'Departemen',
        'Merchandise',
        'ID Card',
        'Waktu Redeem (WIB)',
      ];
      const rows = data.data.map((entry: RedeemHistoryEntry, index: number) => [
        index + 1,
        entry.nik,
        entry.employee_name || '-',
        entry.departemen,
        entry.prize_name,
        entry.rfid_code || '-',
        formatJakartaDateTime(entry.redeemed_at),
      ]);

      const csvContent = [
        'sep=;',
        buildCsvLine(['Laporan History Redeem Merchandise']),
        buildCsvLine(['Tanggal Export', `${formatJakartaDateTime(exportedAt)} WIB`]),
        '',
        buildCsvLine(headers),
        ...rows.map(buildCsvLine),
      ].join('\r\n');

      const filenameTimestamp = new Intl.DateTimeFormat('sv-SE', {
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
        hour12: false,
        timeZone: 'Asia/Jakarta',
      })
        .format(exportedAt)
        .replace(/\D/g, '');
      const blob = new Blob([`\uFEFF${csvContent}`], { type: 'text/csv;charset=utf-8;' });
      const link = document.createElement('a');
      const url = URL.createObjectURL(blob);
      link.href = url;
      link.download = `history-redeem-merchandise-${filenameTimestamp}.csv`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      URL.revokeObjectURL(url);

      toast({
        title: 'Sukses',
        description: 'History berhasil diunduh',
      });
    } catch (error) {
      console.error('[v0] Export error:', error);
      setErrorMessage('Gagal mengekspor history.');
    }
  };

  return (
    <main className="shell">
      <section className="card">
        <p className="badge">Pembagian Merchandise</p>
        <h1>Input NIK Pekerja</h1>
        <p className="subtitle">
          Masukkan Nomor Induk Karyawan, lalu klik submit untuk melihat merchandise yang didapat.
        </p>

        <form onSubmit={handleSubmit} className="form" autoComplete="off">
          <div className="form-row">
            <div className="form-group">
              <label htmlFor="nikInput" className="input-label">
                NIK
              </label>
              <input
                ref={nikInputRef}
                id="nikInput"
                type="text"
                inputMode="numeric"
                maxLength={20}
                value={nik}
                onChange={(e) => setNik(e.target.value)}
                placeholder="Ketik NIK karyawan..."
                required
              />
            </div>
            <div className="form-group">
              <label htmlFor="idCardInput" className="input-label">
                ID Card
              </label>
              <input
                ref={idCardRef}
                id="idCardInput"
                type="text"
                value={idCardCode}
                onChange={(e) => handleIdCardChange(e.target.value)}
                onBlur={() => lookupIdCard(idCardCode)}
                placeholder="Scan ID card..."
              />
            </div>
          </div>
          {idCardMessage && (
            <p className="helper-message" role="status">
              {isLookingUpCard ? 'Membaca ID card...' : idCardMessage}
            </p>
          )}
          <div className="input-row">
            <button type="submit" id="submitBtn" disabled={isSubmitting}>
              {isSubmitting ? 'Mengundi...' : 'Submit'}
            </button>
          </div>
          {errorMessage && (
            <p className="error-message" role="alert">
              {errorMessage}
            </p>
          )}
        </form>

        {showReveal && (
          <section className="reveal" role="status" aria-live="polite">
            <div className="reveal-spinner" aria-hidden="true"></div>
            <p className="reveal-text">NIK {nik} sedang diundi...</p>
          </section>
        )}

        {result && !showSurprise && (
          <section className="result result-reveal" role="status" aria-live="polite">
            <p className="result-label">
              Merchandise untuk NIK <span id="resultNik">{result.nik}</span>
            </p>
            <h2>{result.prize_name}</h2>
            <p className="result-meta">
              Waktu: {new Date(result.redeemed_at).toLocaleString('id-ID')}
            </p>
          </section>
        )}

        <div className="actions">
          <button type="button" onClick={handleExport} className="ghost-btn">
            Export History ke CSV
          </button>
        </div>
      </section>

      {showSurprise && result && (
        <section className="surprise-overlay is-visible" role="dialog" aria-modal="true">
          <div className="surprise-box">
            <div className="surprise-confetti" aria-hidden="true">
              <span></span>
              <span></span>
              <span></span>
              <span></span>
              <span></span>
              <span></span>
            </div>
            <p className="surprise-tag">Surprise</p>
            <h2 id="surpriseTitle">Selamat!</h2>
            <p className="surprise-desc">Kamu mendapatkan merchandise:</p>
            <div className="surprise-visual">
              <span className="surprise-icon" aria-hidden="true">
                🎁
              </span>
            </div>
            <p className="surprise-merchandise">{result.prize_name}
            </p>
            <p className="surprise-name"> {result.nama}
            </p>
            <p className="surprise-nik">
                  NIK: <span>{result.nik}</span>
                    </p>
            <button
              type="button"
              className="close-surprise-btn"
              onClick={() => {
                setShowSurprise(false);
                setNik('');
                setIdCardCode('');
                setIdCardMessage('');
                setResult(null);
                idCardRef.current?.focus();
              }}
            >
              Tutup
            </button>
          </div>
        </section>
      )}

      <style jsx>{`
        :root {
          --bg: #fffaf2;
          --surface: rgba(255, 250, 242, 0.94);
          --surface-border: rgba(107, 31, 42, 0.24);
          --text: #3f1d1d;
          --text-soft: #6b1f2a;
          --primary: #7f1d1d;
          --primary-strong: #651414;
          --accent: #a63b47;
          --danger: #f43f5e;
          --ok: #22c55e;
        }

        *,
        *::before,
        *::after {
          box-sizing: border-box;
        }

        :global(html),
        :global(body) {
          margin: 0;
          height: 100%;
          font-family: 'Inter', system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif;
          color: var(--text);
          background: radial-gradient(circle at 14% 18%, rgba(166, 59, 71, 0.2), transparent 42%),
            radial-gradient(circle at 82% 10%, rgba(127, 29, 29, 0.13), transparent 40%),
            linear-gradient(160deg, #fffaf2 0%, #f8ead8 48%, #fff5e8 100%);
        }

        :global(body) {
          min-height: 100dvh;
          display: flex;
          align-items: center;
          justify-content: center;
          padding: 24px;
        }

        .shell {
          width: min(680px, 100%);
        }

        .card {
          position: relative;
          overflow: hidden;
          background: linear-gradient(135deg, rgba(255, 252, 246, 0.9), rgba(247, 232, 216, 0.83)),
            url('https://hebbkx1anhila5yf.public.blob.vercel-storage.com/card-background-CcOvGX39n74239YfphrrKAPJHoXonk.png')
              center/cover no-repeat;
          border: 1px solid var(--surface-border);
          border-radius: 24px;
          padding: 30px;
          box-shadow: 0 16px 30px rgba(107, 31, 42, 0.2), inset 0 1px 0 rgba(255, 255, 255, 0.7);
        }

        .card::before {
          content: '';
          position: absolute;
          inset: 0;
          pointer-events: none;
          background: linear-gradient(
            165deg,
            rgba(127, 29, 29, 0.12),
            rgba(255, 255, 255, 0.14) 45%,
            rgba(107, 31, 42, 0.1)
          );
        }

        .card > * {
          position: relative;
          z-index: 1;
        }

        .badge {
          display: inline-flex;
          align-items: center;
          gap: 6px;
          margin: 0;
          padding: 6px 10px;
          border-radius: 999px;
          background: rgba(127, 29, 29, 0.12);
          color: #6b1f2a;
          font-size: 12px;
          font-weight: 700;
          letter-spacing: 0.04em;
          text-transform: uppercase;
        }

        h1 {
          margin: 14px 0 8px;
          font-size: clamp(28px, 4vw, 38px);
          line-height: 1.1;
        }

        .subtitle {
          margin: 0 0 24px;
          color: #6b1f2a;
          font-size: 15px;
          line-height: 1.6;
        }

        .form {
          margin-top: 20px;
          display: grid;
          gap: 16px;
        }

        .form-row {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 12px;
        }

        @media (max-width: 480px) {
          .form-row {
            grid-template-columns: 1fr;
          }
        }

        .form-group {
          display: grid;
          gap: 8px;
        }

        .input-label {
          font-size: 13px;
          color: #6b1f2a;
          font-weight: 600;
        }

        .input-row {
          display: flex;
          flex-wrap: wrap;
          gap: 10px;
        }

        input[type='text'] {
          flex: 1 1 270px;
          height: 50px;
          border-radius: 14px;
          border: 1px solid rgba(107, 31, 42, 0.3);
          background: rgba(255, 250, 245, 0.96);
          color: var(--text);
          padding: 0 16px;
          font-size: 15px;
          font-weight: 500;
          outline: none;
          transition: border-color 0.2s ease, box-shadow 0.2s ease;
        }

        input[type='text']:focus {
          border-color: rgba(127, 29, 29, 0.82);
          box-shadow: 0 0 0 3px rgba(127, 29, 29, 0.2);
        }

        button[type='submit'] {
          height: 50px;
          border: none;
          border-radius: 14px;
          padding: 0 24px;
          cursor: pointer;
          color: #ffffff;
          font-weight: 700;
          font-size: 14px;
          background: linear-gradient(135deg, var(--primary), var(--accent));
          transition: transform 0.15s ease, box-shadow 0.2s ease, filter 0.2s ease;
        }

        button[type='submit']:hover {
          transform: translateY(-1px);
          box-shadow: 0 10px 18px rgba(107, 31, 42, 0.3);
          filter: saturate(1.05);
        }

        button[type='submit']:active {
          transform: translateY(0);
        }

        button[type='submit']:disabled {
          cursor: not-allowed;
          opacity: 0.72;
          transform: none;
          box-shadow: none;
        }

        .error-message {
          margin: 0;
          min-height: 20px;
          color: #fb7185;
          font-size: 13px;
        }

        .helper-message {
          margin: -6px 0 0;
          color: #6b1f2a;
          font-size: 13px;
          line-height: 1.45;
        }

        .reveal {
          margin-top: 18px;
          border-radius: 18px;
          padding: 14px 16px;
          display: flex;
          align-items: center;
          gap: 10px;
          background: rgba(127, 29, 29, 0.09);
          border: 1px solid rgba(107, 31, 42, 0.25);
        }

        .reveal-spinner {
          width: 20px;
          height: 20px;
          border-radius: 50%;
          border: 3px solid rgba(107, 31, 42, 0.24);
          border-top-color: rgba(107, 31, 42, 0.95);
          animation: spin 0.85s linear infinite;
        }

        .reveal-text {
          margin: 0;
          color: #6b1f2a;
          font-size: 14px;
          font-weight: 600;
          letter-spacing: 0.01em;
        }

        .result {
          margin-top: 18px;
          border-radius: 18px;
          padding: 16px;
          background: rgba(255, 249, 242, 0.88);
          border: 1px solid rgba(107, 31, 42, 0.24);
        }

        .result.result-reveal {
          animation: resultReveal 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
        }

        .result-label {
          margin: 0 0 6px;
          color: #6b1f2a;
          font-size: 13px;
        }

        .result h2 {
          margin: 0;
          color: #7f1d1d;
          font-size: clamp(22px, 3.5vw, 28px);
        }

        .result-meta {
          margin: 8px 0 0;
          color: #7a2d2d;
          font-size: 12px;
        }

        .actions {
          margin-top: 18px;
          display: flex;
          flex-wrap: wrap;
          align-items: center;
          gap: 10px 14px;
        }

        .ghost-btn {
          border: 1px solid rgba(107, 31, 42, 0.3);
          color: #6b1f2a;
          background: rgba(255, 251, 247, 0.78);
          height: 40px;
          padding: 0 16px;
          border-radius: 12px;
          font-weight: 600;
          cursor: pointer;
          transition: border-color 0.2s ease, color 0.2s ease, background-color 0.2s ease;
        }

        .ghost-btn:hover {
          border-color: rgba(107, 31, 42, 0.75);
          color: #ffffff;
          background: rgba(107, 31, 42, 0.92);
        }

        :global(body.popup-open) {
          overflow: hidden;
        }

        .surprise-overlay {
          position: fixed;
          inset: 0;
          z-index: 1000;
          display: grid;
          place-items: center;
          padding: 24px;
          background: radial-gradient(circle at 20% 10%, rgba(255, 255, 255, 0.22), transparent 38%),
            radial-gradient(circle at 80% 88%, rgba(255, 221, 221, 0.22), transparent 40%),
            linear-gradient(160deg, rgba(76, 17, 25, 0.94), rgba(58, 12, 20, 0.95));
          opacity: 0;
          pointer-events: none;
          transition: opacity 0.25s ease;
        }

        .surprise-overlay.is-visible {
          opacity: 1;
          pointer-events: auto;
        }

        .surprise-box {
          position: relative;
          width: min(620px, 100%);
          text-align: center;
          color: #fff9f4;
          padding: clamp(26px, 4vw, 38px);
          border-radius: 28px;
          background: linear-gradient(140deg, rgba(186, 64, 79, 0.9), rgba(107, 31, 42, 0.92)),
            url('https://hebbkx1anhila5yf.public.blob.vercel-storage.com/card-background-CcOvGX39n74239YfphrrKAPJHoXonk.png')
              center/cover no-repeat;
          border: 1px solid rgba(255, 231, 220, 0.35);
          box-shadow: 0 28px 55px rgba(0, 0, 0, 0.35), inset 0 1px 0 rgba(255, 255, 255, 0.28);
          transform: translateY(14px) scale(0.98);
          opacity: 0;
          transition: transform 0.34s cubic-bezier(0.34, 1.56, 0.64, 1), opacity 0.34s ease;
        }

        .surprise-overlay.is-visible .surprise-box {
          transform: translateY(0) scale(1);
          opacity: 1;
        }

        .surprise-tag {
          margin: 0 0 4px;
          font-size: 11px;
          font-weight: 700;
          letter-spacing: 0.08em;
          text-transform: uppercase;
          opacity: 0.92;
        }

        .surprise-box h2 {
          margin: 0 0 2px;
          font-size: clamp(30px, 5.5vw, 42px);
          line-height: 1;
        }

        .surprise-desc {
          margin: 0 0 14px;
          font-size: 15px;
          opacity: 0.85;
          line-height: 1.5;
        }

        .surprise-visual {
          margin: 16px 0;
          display: grid;
          place-items: center;
        }

        .surprise-icon {
          font-size: clamp(52px, 10vw, 86px);
          line-height: 1;
          display: inline-block;
          animation: bounce 0.6s cubic-bezier(0.68, -0.55, 0.265, 1.55) forwards;
        }

        .surprise-merchandise {
          margin: 12px 0;
          font-size: clamp(20px, 4.5vw, 28px);
          font-weight: 700;
          line-height: 1.2;
        }

        .surprise-nik {
          margin: 0 0 20px;
          font-size: 14px;
          opacity: 0.8;
        }

        .surprise-nik span {
          font-weight: 700;
          font-size: 16px;
        }

        .close-surprise-btn {
          height: 44px;
          padding: 0 28px;
          border: none;
          border-radius: 12px;
          background: rgba(255, 255, 255, 0.2);
          color: #ffffff;
          font-weight: 600;
          font-size: 14px;
          cursor: pointer;
          transition: background-color 0.2s ease, transform 0.15s ease;
        }

        .close-surprise-btn:hover {
          background: rgba(255, 255, 255, 0.3);
          transform: translateY(-1px);
        }

        .close-surprise-btn:active {
          transform: translateY(0);
        }

        .surprise-confetti {
          position: absolute;
          width: 100%;
          height: 100%;
          overflow: hidden;
          pointer-events: none;
        }

        .surprise-confetti span {
          position: absolute;
          width: 10px;
          height: 10px;
          background: #fbbf24;
          border-radius: 50%;
          animation: confetti 2.5s ease-out forwards;
        }

        .surprise-confetti span:nth-child(1) {
          left: 10%;
          top: -10px;
          animation-delay: 0s;
          background: #f97316;
        }

        .surprise-confetti span:nth-child(2) {
          left: 20%;
          top: -10px;
          animation-delay: 0.1s;
          background: #fbbf24;
        }

        .surprise-confetti span:nth-child(3) {
          left: 50%;
          top: -10px;
          animation-delay: 0.2s;
          background: #a63b47;
        }

        .surprise-confetti span:nth-child(4) {
          left: 80%;
          top: -10px;
          animation-delay: 0.1s;
          background: #fbbf24;
        }

        .surprise-confetti span:nth-child(5) {
          left: 35%;
          top: -10px;
          animation-delay: 0s;
          background: #f97316;
        }

        .surprise-confetti span:nth-child(6) {
          left: 65%;
          top: -10px;
          animation-delay: 0.2s;
          background: #a63b47;
        }

        @keyframes spin {
          from {
            transform: rotate(0deg);
          }
          to {
            transform: rotate(360deg);
          }
        }

        @keyframes resultReveal {
          from {
            opacity: 0;
            transform: translateY(12px);
          }
          to {
            opacity: 1;
            transform: translateY(0);
          }
        }

        @keyframes bounce {
          0% {
            transform: translateY(-20px) scale(0.8);
            opacity: 0;
          }
          50% {
            transform: translateY(0) scale(1.1);
          }
          100% {
            transform: translateY(0) scale(1);
            opacity: 1;
          }
        }

        @keyframes confetti {
          0% {
            transform: translateY(0) rotate(0deg);
            opacity: 1;
          }
          100% {
            transform: translateY(600px) rotate(720deg);
            opacity: 0;
          }
        }
      `}</style>
    </main>
  );
}
