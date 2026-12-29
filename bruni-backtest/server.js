const express = require('express');
const app = express();
const PORT = process.env.PORT || 10000;
const API_KEY = process.env.TWELVE_DATA_API_KEY || '';

app.use(express.json({ limit: '100kb' }));
app.use(express.static('public'));

app.get('/healthz', (_req, res) => res.json({ status: 'ok', service: 'bruni-backtest' }));

app.get('/api/status', (_req, res) => {
  res.json({
    service: 'Bruni historical data workspace',
    provider: 'Twelve Data',
    api_key_configured: Boolean(API_KEY),
    default_symbol: 'AUD/CAD',
    default_interval: '15min'
  });
});

app.get('/api/candles', async (req, res) => {
  if (!API_KEY) return res.status(503).json({ error: 'Twelve Data API key is not configured on this service yet.' });

  const symbol = String(req.query.symbol || 'AUD/CAD').toUpperCase();
  const interval = String(req.query.interval || '15min');
  const outputsize = Math.min(5000, Math.max(100, Number.parseInt(req.query.outputsize || '5000', 10)));
  if (!/^[A-Z]{3}\/[A-Z]{3}$/.test(symbol)) return res.status(400).json({ error: 'Symbol must be a forex pair such as AUD/CAD.' });
  if (interval !== '15min') return res.status(400).json({ error: 'This first study is limited to 15min candles.' });
  if (!Number.isInteger(outputsize)) return res.status(400).json({ error: 'outputsize must be an integer.' });

  try {
    const url = new URL('https://api.twelvedata.com/time_series');
    url.searchParams.set('symbol', symbol);
    url.searchParams.set('interval', interval);
    url.searchParams.set('outputsize', String(outputsize));
    url.searchParams.set('timezone', 'UTC');
    url.searchParams.set('order', 'ASC');
    url.searchParams.set('apikey', API_KEY);
    const upstream = await fetch(url);
    const data = await upstream.json();
    if (!upstream.ok || data.status === 'error' || data.code) {
      return res.status(502).json({ error: data.message || 'Twelve Data request failed', code: data.code || upstream.status });
    }
    if (!Array.isArray(data.values)) return res.status(502).json({ error: 'Unexpected Twelve Data response shape.' });
    const candles = data.values.map(c => ({
      datetime: c.datetime, open: Number(c.open), high: Number(c.high),
      low: Number(c.low), close: Number(c.close), volume: c.volume == null ? null : Number(c.volume)
    })).filter(c => [c.open,c.high,c.low,c.close].every(Number.isFinite));
    res.set('Cache-Control', 'private, max-age=60');
    res.json({ symbol, interval, count: candles.length, timezone: 'UTC', candles });
  } catch (error) {
    res.status(500).json({ error: error.message || 'Server error fetching candles.' });
  }
});

app.listen(PORT, () => console.log('Bruni backtest data service listening on ' + PORT));
