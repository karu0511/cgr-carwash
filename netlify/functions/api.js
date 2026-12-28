function makeRes() {
  const r = { statusCode: 200, headers: {}, chunks: [], headersSent: false };
  r.setHeader = (k, v) => { r.headers[k.toLowerCase()] = v; };
  r.writeHead = (c, h = {}) => { r.statusCode = c; for (const k in h) r.setHeader(k, h[k]); };
  r.write = (c) => r.chunks.push(c);
  r.end = (c) => { if (c) r.chunks.push(c); r.headersSent = true; };
  return r;
}

exports.handler = async (event) => {
  let run;
  try { ({ run } = require('../../server.js')); }
  catch (e) { return { statusCode: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ error: 'Load failed: ' + e.message }) }; }
  const h = event.headers || {};
  const url = event.rawUrl ? new URL(event.rawUrl) : null;
  const req = {
    method: event.httpMethod,
    url: url ? url.pathname + url.search : event.path,
    headers: h,
    socket: { remoteAddress: h['x-nf-client-connection-ip'] || h['client-ip'] || 'unknown' },
    rawBody: event.isBase64Encoded ? Buffer.from(event.body || '', 'base64').toString() : event.body || '',
  };
  for (let attempt = 0; attempt < 4; attempt++) {
    const res = makeRes();
    try {
      await run(req, res);
    } catch (e) {
      if (e.conflict) continue;
      console.error(e);
      return { statusCode: 500, headers: { 'content-type': 'application/json' }, body: JSON.stringify({ error: 'Server error: ' + e.message }) };
    }
    const { 'set-cookie': cookie, ...headers } = res.headers;
    const out = { statusCode: res.statusCode, headers, body: res.chunks.join('') };
    if (cookie) out.multiValueHeaders = { 'Set-Cookie': [cookie] };
    return out;
  }
  return { statusCode: 503, headers: { 'content-type': 'application/json' }, body: '{"error":"Busy, please try again."}' };
};
