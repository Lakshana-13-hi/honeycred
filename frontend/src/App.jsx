import { useState, useEffect, useCallback } from "react";

// ── Config ─────────────────────────────────────────────────────────────────────
const API = import.meta.env.VITE_API_URL || "http://localhost:8000";

// ── Helpers ────────────────────────────────────────────────────────────────────
const ago = (iso) => {
  const d = new Date(iso + "Z");
  const s = Math.floor((Date.now() - d) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`;
  return `${Math.floor(s / 86400)}d ago`;
};

const CRED_TYPES = [
  "api_key", "aws_access_key", "aws_secret",
  "db_password", "github_token", "stripe_key"
];

const TYPE_ICONS = {
  api_key: "⚡",
  aws_access_key: "☁️",
  aws_secret: "🔐",
  db_password: "🗄️",
  github_token: "🐙",
  stripe_key: "💳",
};

// ── Styles ─────────────────────────────────────────────────────────────────────
const CSS = `
  @import url('https://fonts.googleapis.com/css2?family=IBM+Plex+Mono:wght@400;500;600&family=Syne:wght@700;800&display=swap');

  *, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

  :root {
    --bg: #0a0c0f;
    --surface: #111318;
    --border: #1e2128;
    --border-bright: #2e3340;
    --text: #e2e8f0;
    --muted: #6b7280;
    --honey: #f59e0b;
    --honey-dim: #92400e;
    --red: #ef4444;
    --red-dim: #7f1d1d;
    --green: #10b981;
    --green-dim: #064e3b;
    --blue: #3b82f6;
    --mono: 'IBM Plex Mono', monospace;
    --display: 'Syne', sans-serif;
  }

  body { background: var(--bg); color: var(--text); font-family: var(--mono); }

  .app { min-height: 100vh; display: flex; flex-direction: column; }

  /* Header */
  .header {
    border-bottom: 1px solid var(--border);
    padding: 16px 32px;
    display: flex; align-items: center; gap: 16px;
    background: var(--surface);
    position: sticky; top: 0; z-index: 100;
  }
  .logo { font-family: var(--display); font-size: 1.4rem; font-weight: 800; color: var(--honey); letter-spacing: -0.02em; }
  .logo span { color: var(--muted); font-weight: 700; }
  .tag { background: var(--honey-dim); color: var(--honey); font-size: 0.65rem; padding: 2px 8px; border-radius: 2px; font-weight: 600; letter-spacing: 0.08em; }
  .spacer { flex: 1; }
  .live-dot { width: 8px; height: 8px; border-radius: 50%; background: var(--green); animation: pulse 2s infinite; }
  @keyframes pulse { 0%,100%{opacity:1} 50%{opacity:0.4} }
  .live-text { font-size: 0.7rem; color: var(--green); }

  /* Layout */
  .main { display: grid; grid-template-columns: 1fr 380px; gap: 0; flex: 1; }
  .left { border-right: 1px solid var(--border); padding: 24px; display: flex; flex-direction: column; gap: 24px; }
  .right { padding: 24px; display: flex; flex-direction: column; gap: 20px; }

  /* Stats */
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 12px; }
  .stat {
    background: var(--surface); border: 1px solid var(--border);
    padding: 16px; border-radius: 4px;
  }
  .stat-val { font-family: var(--display); font-size: 2rem; font-weight: 800; color: var(--honey); line-height: 1; }
  .stat-label { font-size: 0.65rem; color: var(--muted); margin-top: 6px; letter-spacing: 0.06em; text-transform: uppercase; }

  /* Section */
  .section-title {
    font-size: 0.65rem; color: var(--muted); letter-spacing: 0.12em;
    text-transform: uppercase; border-bottom: 1px solid var(--border);
    padding-bottom: 10px; margin-bottom: 14px;
    display: flex; align-items: center; justify-content: space-between;
  }

  /* Create form */
  .create-panel {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 4px; padding: 20px;
  }
  .field { margin-bottom: 14px; }
  .field label { display: block; font-size: 0.65rem; color: var(--muted); letter-spacing: 0.08em; margin-bottom: 6px; text-transform: uppercase; }
  .field input, .field select {
    width: 100%; background: var(--bg); border: 1px solid var(--border-bright);
    color: var(--text); padding: 9px 12px; font-family: var(--mono);
    font-size: 0.8rem; border-radius: 3px; outline: none;
    transition: border-color 0.15s;
  }
  .field input:focus, .field select:focus { border-color: var(--honey); }
  .field select option { background: var(--bg); }

  .btn {
    background: var(--honey); color: #000; border: none; padding: 10px 20px;
    font-family: var(--mono); font-size: 0.8rem; font-weight: 600;
    cursor: pointer; border-radius: 3px; width: 100%; letter-spacing: 0.04em;
    transition: opacity 0.15s;
  }
  .btn:hover { opacity: 0.85; }
  .btn:disabled { opacity: 0.4; cursor: not-allowed; }
  .btn-sm {
    background: transparent; border: 1px solid var(--border-bright);
    color: var(--muted); padding: 4px 10px; font-family: var(--mono);
    font-size: 0.7rem; cursor: pointer; border-radius: 2px;
    transition: all 0.15s;
  }
  .btn-sm:hover { border-color: var(--red); color: var(--red); }

  /* Credentials list */
  .creds-list { display: flex; flex-direction: column; gap: 10px; }
  .cred-card {
    background: var(--surface); border: 1px solid var(--border);
    border-radius: 4px; padding: 14px 16px;
    transition: border-color 0.15s;
  }
  .cred-card:hover { border-color: var(--border-bright); }
  .cred-card.triggered { border-left: 3px solid var(--red); }
  .cred-top { display: flex; align-items: flex-start; gap: 10px; margin-bottom: 10px; }
  .cred-icon { font-size: 1.1rem; flex-shrink: 0; margin-top: 2px; }
  .cred-label { font-size: 0.9rem; font-weight: 600; color: var(--text); }
  .cred-type { font-size: 0.65rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; }
  .cred-actions { margin-left: auto; display: flex; gap: 6px; align-items: center; }
  .cred-value {
    font-size: 0.72rem; color: var(--honey); background: rgba(245,158,11,0.06);
    border: 1px solid rgba(245,158,11,0.15); border-radius: 3px;
    padding: 7px 10px; word-break: break-all; cursor: pointer;
    position: relative; transition: background 0.15s;
  }
  .cred-value:hover { background: rgba(245,158,11,0.12); }
  .cred-value::after { content: "CLICK TO COPY"; position: absolute; right: 8px; top: 50%; transform: translateY(-50%); font-size: 0.55rem; color: var(--muted); opacity: 0; transition: opacity 0.15s; }
  .cred-value:hover::after { opacity: 1; }
  .cred-meta { display: flex; gap: 16px; margin-top: 8px; }
  .cred-meta-item { font-size: 0.65rem; color: var(--muted); }
  .badge {
    font-size: 0.6rem; padding: 2px 7px; border-radius: 2px;
    font-weight: 600; letter-spacing: 0.06em; text-transform: uppercase;
  }
  .badge-red { background: var(--red-dim); color: var(--red); }
  .badge-green { background: var(--green-dim); color: var(--green); }
  .badge-honey { background: var(--honey-dim); color: var(--honey); }

  /* Alerts feed */
  .alerts-feed { display: flex; flex-direction: column; gap: 10px; overflow-y: auto; max-height: 600px; }
  .alert-card {
    background: var(--surface); border: 1px solid var(--red-dim);
    border-left: 3px solid var(--red); border-radius: 4px; padding: 12px 14px;
    animation: slideIn 0.3s ease;
  }
  @keyframes slideIn { from{opacity:0;transform:translateX(10px)} to{opacity:1;transform:translateX(0)} }
  .alert-top { display: flex; align-items: center; gap: 8px; margin-bottom: 8px; }
  .alert-icon { color: var(--red); font-size: 0.9rem; }
  .alert-label { font-size: 0.8rem; font-weight: 600; color: var(--red); }
  .alert-time { font-size: 0.65rem; color: var(--muted); margin-left: auto; }
  .alert-row { font-size: 0.7rem; color: var(--muted); margin-bottom: 3px; display: flex; gap: 6px; }
  .alert-row span { color: var(--text); word-break: break-all; }

  .empty { color: var(--muted); font-size: 0.75rem; text-align: center; padding: 32px; }

  .toast {
    position: fixed; bottom: 24px; right: 24px;
    background: var(--honey); color: #000; padding: 10px 18px;
    border-radius: 4px; font-size: 0.8rem; font-weight: 600;
    animation: toastIn 0.3s, toastOut 0.3s 1.7s forwards;
    z-index: 9999;
  }
  @keyframes toastIn { from{opacity:0;transform:translateY(10px)} to{opacity:1;transform:translateY(0)} }
  @keyframes toastOut { from{opacity:1} to{opacity:0} }

  .copy-box {
    display: flex; gap: 8px; align-items: center; margin-top: 12px;
    background: var(--bg); border: 1px solid var(--border-bright);
    border-radius: 3px; padding: 8px 12px;
  }
  .copy-box input { flex: 1; background: none; border: none; color: var(--blue); font-family: var(--mono); font-size: 0.7rem; outline: none; }
  .copy-label { font-size: 0.6rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; white-space: nowrap; }

  @media (max-width: 900px) {
    .main { grid-template-columns: 1fr; }
    .left { border-right: none; border-bottom: 1px solid var(--border); }
    .stats { grid-template-columns: repeat(2, 1fr); }
  }
`;

// ── Components ─────────────────────────────────────────────────────────────────
function Toast({ msg, onDone }) {
  useEffect(() => {
    const t = setTimeout(onDone, 2000);
    return () => clearTimeout(t);
  }, [onDone]);
  return <div className="toast">{msg}</div>;
}

function StatCard({ val, label }) {
  return (
    <div className="stat">
      <div className="stat-val">{val}</div>
      <div className="stat-label">{label}</div>
    </div>
  );
}

function CredCard({ cred, onDelete, onCopy }) {
  const trapUrl = `${API}/trap/${cred.tracking_token}`;
  return (
    <div className={`cred-card ${cred.trigger_count > 0 ? "triggered" : ""}`}>
      <div className="cred-top">
        <div className="cred-icon">{TYPE_ICONS[cred.cred_type] || "🔑"}</div>
        <div>
          <div className="cred-label">{cred.label}</div>
          <div className="cred-type">{cred.cred_type.replace(/_/g, " ")}</div>
        </div>
        <div className="cred-actions">
          {cred.trigger_count > 0 && (
            <span className="badge badge-red">🚨 {cred.trigger_count} hits</span>
          )}
          {cred.is_active ? (
            <span className="badge badge-green">active</span>
          ) : (
            <span className="badge" style={{ background: "#1f1f1f", color: "#666" }}>expired</span>
          )}
          <button className="btn-sm" onClick={() => onDelete(cred.id)}>revoke</button>
        </div>
      </div>

      <div className="cred-value" onClick={() => onCopy(cred.fake_value)}>
        {cred.fake_value}
      </div>

      <div className="copy-box">
        <span className="copy-label">trap url</span>
        <input readOnly value={trapUrl} />
        <button className="btn-sm" onClick={() => onCopy(trapUrl)} style={{ whiteSpace: "nowrap" }}>copy</button>
      </div>

      <div className="cred-meta">
        <div className="cred-meta-item">created {ago(cred.created_at)}</div>
        {cred.expires_at && (
          <div className="cred-meta-item">expires {ago(cred.expires_at)}</div>
        )}
        <div className="cred-meta-item">token: {cred.tracking_token}</div>
      </div>
    </div>
  );
}

function AlertCard({ alert }) {
  return (
    <div className="alert-card">
      <div className="alert-top">
        <span className="alert-icon">🚨</span>
        <div className="alert-label">{alert.label}</div>
        <div className="alert-time">{ago(alert.triggered_at)}</div>
      </div>
      <div className="alert-row">IP: <span>{alert.ip_address}</span></div>
      <div className="alert-row">Location: <span>{alert.geo_city}, {alert.geo_country}</span></div>
      <div className="alert-row">UA: <span style={{ fontSize: "0.65rem" }}>{alert.user_agent?.slice(0, 80)}</span></div>
      <div className="alert-row">Type: <span>{alert.cred_type}</span></div>
    </div>
  );
}

// ── Main App ───────────────────────────────────────────────────────────────────
export default function App() {
  const [creds, setCreds] = useState([]);
  const [alerts, setAlerts] = useState([]);
  const [stats, setStats] = useState({});
  const [toast, setToast] = useState(null);
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    label: "",
    cred_type: "api_key",
    webhook_url: "",
    expires_in_days: 30,
  });

  const fetchAll = useCallback(async () => {
    try {
      const [c, a, s] = await Promise.all([
        fetch(`${API}/api/credentials`).then(r => r.json()),
        fetch(`${API}/api/alerts`).then(r => r.json()),
        fetch(`${API}/api/stats`).then(r => r.json()),
      ]);
      setCreds(c);
      setAlerts(a);
      setStats(s);
    } catch (e) {
      console.error("Fetch failed:", e);
    }
  }, []);

  useEffect(() => {
    fetchAll();
    const t = setInterval(fetchAll, 8000);
    return () => clearInterval(t);
  }, [fetchAll]);

  const createCred = async () => {
    if (!form.label.trim()) return;
    setLoading(true);
    try {
      const res = await fetch(`${API}/api/credentials`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ...form,
          webhook_url: form.webhook_url || undefined,
          expires_in_days: form.expires_in_days || 30,
        }),
      });
      if (res.ok) {
        setForm({ label: "", cred_type: "api_key", webhook_url: "", expires_in_days: 30 });
        setToast("🍯 Honeycred deployed!");
        fetchAll();
      }
    } catch (e) {
      setToast("Error creating credential");
    }
    setLoading(false);
  };

  const deleteCred = async (id) => {
    await fetch(`${API}/api/credentials/${id}`, { method: "DELETE" });
    setToast("Credential revoked");
    fetchAll();
  };

  const copy = (val) => {
    navigator.clipboard.writeText(val).then(() => setToast("Copied!"));
  };

  return (
    <>
      <style>{CSS}</style>
      <div className="app">
        <header className="header">
          <div className="logo">Honey<span>Cred</span></div>
          <div className="tag">DECEPTION TECH</div>
          <div className="spacer" />
          <div className="live-dot" />
          <div className="live-text">LIVE MONITOR</div>
        </header>

        <div className="main">
          {/* LEFT PANEL */}
          <div className="left">
            <div className="stats">
              <StatCard val={stats.active_credentials ?? "—"} label="Active Traps" />
              <StatCard val={stats.total_triggers ?? "—"} label="Total Hits" />
              <StatCard val={stats.triggers_last_24h ?? "—"} label="24h Hits" />
              <StatCard val={stats.total_credentials ?? "—"} label="All Time" />
            </div>

            <div>
              <div className="section-title">
                <span>Active Honeycreds</span>
                <span style={{ color: "#374151" }}>↓ newest first</span>
              </div>
              <div className="creds-list">
                {creds.filter(c => c.is_active).length === 0 && (
                  <div className="empty">No active traps. Deploy your first honeycred →</div>
                )}
                {creds.filter(c => c.is_active).map(c => (
                  <CredCard key={c.id} cred={c} onDelete={deleteCred} onCopy={copy} />
                ))}
              </div>
            </div>
          </div>

          {/* RIGHT PANEL */}
          <div className="right">
            <div>
              <div className="section-title">Deploy New Honeycred</div>
              <div className="create-panel">
                <div className="field">
                  <label>Label / Description</label>
                  <input
                    placeholder="e.g. prod-db-password, stripe-live-key"
                    value={form.label}
                    onChange={e => setForm(f => ({ ...f, label: e.target.value }))}
                    onKeyDown={e => e.key === "Enter" && createCred()}
                  />
                </div>
                <div className="field">
                  <label>Credential Type</label>
                  <select value={form.cred_type} onChange={e => setForm(f => ({ ...f, cred_type: e.target.value }))}>
                    {CRED_TYPES.map(t => (
                      <option key={t} value={t}>{TYPE_ICONS[t]} {t.replace(/_/g, " ")}</option>
                    ))}
                  </select>
                </div>
                <div className="field">
                  <label>Webhook URL (optional)</label>
                  <input
                    placeholder="https://hooks.slack.com/..."
                    value={form.webhook_url}
                    onChange={e => setForm(f => ({ ...f, webhook_url: e.target.value }))}
                  />
                </div>
                <div className="field">
                  <label>Expires in (days)</label>
                  <input
                    type="number" min="1" max="365"
                    value={form.expires_in_days}
                    onChange={e => setForm(f => ({ ...f, expires_in_days: parseInt(e.target.value) || 30 }))}
                  />
                </div>
                <button className="btn" onClick={createCred} disabled={loading || !form.label.trim()}>
                  {loading ? "Deploying…" : "🍯 Deploy Honeycred"}
                </button>
              </div>
            </div>

            <div>
              <div className="section-title">
                <span>🚨 Alert Feed</span>
                <span style={{ color: alerts.length > 0 ? "var(--red)" : "#374151" }}>
                  {alerts.length} total
                </span>
              </div>
              <div className="alerts-feed">
                {alerts.length === 0 && (
                  <div className="empty">No attacker activity yet.<br />Traps are armed and waiting.</div>
                )}
                {alerts.map(a => <AlertCard key={a.id} alert={a} />)}
              </div>
            </div>
          </div>
        </div>
      </div>
      {toast && <Toast msg={toast} onDone={() => setToast(null)} />}
    </>
  );
}
