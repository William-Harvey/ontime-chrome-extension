// OnTime reminder bar, shown along the bottom of web pages when the user turns it on in Settings.
// It reads only the small display state OnTime publishes; it never reads or changes the page.
(() => {
  if (globalThis.__ontimeTabBar) return;
  globalThis.__ontimeTabBar = true;
  let host, root, bar, label, countdown, timer, current = null, closed = '';

  function build() {
    host = document.createElement('ontime-reminder-bar');
    host.style.cssText = 'all:initial;position:fixed;left:0;right:0;bottom:0;z-index:2147483647;display:block';
    root = host.attachShadow({mode: 'closed'});
    root.innerHTML = `<style>
      .bar{display:grid;grid-template-columns:36px 1fr 36px;align-items:center;padding:9px 12px;font:600 14px/1.3 system-ui,-apple-system,"Segoe UI",sans-serif;color:#fff;box-shadow:0 -4px 18px rgba(0,0,0,.18)}
      .content{grid-column:2;display:flex;justify-content:center;align-items:center;gap:12px;min-width:0}
      .sep{opacity:.55;font-weight:400}
      .first{background:#15803d}
      .second{background:#c2410c;animation:flash 1s steps(1,end) infinite}
      @keyframes flash{50%{background:#9a3412}}
      @media (prefers-reduced-motion:reduce){.second{animation:none}}
      .brand{opacity:.9;font-weight:500;white-space:nowrap}
      .label{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
      .time{font-variant-numeric:tabular-nums;white-space:nowrap}
      button{all:unset;cursor:pointer;width:28px;height:28px;border-radius:6px;text-align:center;font-size:20px;line-height:28px;grid-column:3;justify-self:end}
      button:hover{background:rgba(255,255,255,.2)}button:focus-visible{outline:2px solid #fff}
    </style><div class="bar" role="status"><div class="content"><span class="brand">◷ OnTime</span><span class="sep" aria-hidden="true">|</span><span class="label"></span><span class="sep" aria-hidden="true">|</span><span class="time"></span></div><button type="button" aria-label="Close OnTime reminder bar" title="Close">×</button></div>`;
    bar = root.querySelector('.bar'); label = root.querySelector('.label'); countdown = root.querySelector('.time');
    root.querySelector('button').addEventListener('click', () => {
      if (!current) return;
      // Closing hides this reminder on every tab; the next reminder brings the bar back.
      closed = `${current.id}|${current.level}`; render();
      chrome.storage.session.set({ontimeBarClosed: closed}).catch(() => {});
    });
  }
  function tickCountdown() {
    if (!current) return;
    const seconds = Math.round((current.start - Date.now()) / 1000), abs = Math.abs(seconds);
    const text = `${Math.floor(abs / 60)}:${String(abs % 60).padStart(2, '0')}`;
    countdown.textContent = seconds > 0 ? `starts in ${text}` : seconds > -60 ? 'starting now' : `started ${text} ago`;
  }
  function render() {
    const show = current && closed !== `${current.id}|${current.level}`;
    clearInterval(timer);
    if (!show) { host?.remove(); return; }
    if (!host) build();
    bar.className = `bar ${current.level}`;
    label.textContent = current.test ? 'Test reminder' : current.title || 'Your meeting';
    tickCountdown(); timer = setInterval(tickCountdown, 1000);
    if (!host.isConnected) (document.body || document.documentElement).append(host);
  }
  function update(values) {
    if ('ontimeBar' in values) current = values.ontimeBar || null;
    if ('ontimeBarClosed' in values) closed = values.ontimeBarClosed || '';
    render();
  }
  try {
    chrome.storage.session.get(['ontimeBar', 'ontimeBarClosed']).then(update, () => {});
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'session') return;
      const values = {};
      for (const [key, change] of Object.entries(changes)) values[key] = change.newValue;
      update(values);
    });
  } catch { /* OnTime was updated or removed; this page keeps no bar. */ }
})();
