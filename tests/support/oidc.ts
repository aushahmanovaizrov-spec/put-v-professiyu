/** Учебный поставщик входа по протоколу OpenID Connect. Заменяет Google в проверках; настоящий вход Google он не подтверждает. */
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { exportJWK, generateKeyPair, SignJWT } from 'jose';
export interface Person { sub: string; email: string; name: string; verified?: boolean; nonce?: string; aud?: string }
export async function startOidc(port = 0, host = '127.0.0.1', name = '127.0.0.1') {
  const { publicKey, privateKey } = await generateKeyPair('RS256'); const jwk = { ...(await exportJWK(publicKey)), kid: 'k1', alg: 'RS256', use: 'sig' }; const codes = new Map<string, any>(); const box: { next: Person | null; issuer: string } = { next: null, issuer: '' };
  const s = createServer(async (req, res) => {
    const u = new URL(req.url!, box.issuer); const js = (x: unknown, st = 200) => { res.writeHead(st, { 'content-type': 'application/json' }); res.end(JSON.stringify(x)); };
    if (u.pathname === '/.well-known/openid-configuration') return js({ issuer: box.issuer, authorization_endpoint: box.issuer + '/authorize', token_endpoint: box.issuer + '/token', jwks_uri: box.issuer + '/jwks' }); if (u.pathname === '/jwks') return js({ keys: [jwk] });
    if (u.pathname === '/authorize') { const code = randomUUID(); const q = Object.fromEntries(u.searchParams); codes.set(code, { q, p: box.next }); res.writeHead(302, { location: `${q.redirect_uri}?code=${code}&state=${encodeURIComponent(q.state)}` }); return res.end(); }
    if (u.pathname === '/token') { let b = ''; for await (const c of req) b += c; const f = new URLSearchParams(b); const c = codes.get(f.get('code') || ''); codes.delete(f.get('code') || ''); if (!c || f.get('client_secret') !== 'test-secret' || createHash('sha256').update(f.get('code_verifier') || '').digest('base64url') !== c.q.code_challenge) return js({ error: 'invalid_grant' }, 400);
      const id_token = await new SignJWT({ email: c.p.email, email_verified: c.p.verified ?? true, name: c.p.name, nonce: c.p.nonce ?? c.q.nonce }).setProtectedHeader({ alg: 'RS256', kid: 'k1' }).setIssuer(box.issuer).setAudience(c.p.aud ?? c.q.client_id).setSubject(c.p.sub).setIssuedAt().setExpirationTime('5m').sign(privateKey); return js({ id_token, token_type: 'Bearer' }); }
    js({}, 404);
  });
  await new Promise<void>((r) => s.listen(port, host, () => r())); box.issuer = `http://${name}:${(s.address() as any).port}`; return { box, stop: () => new Promise<void>((r) => { s.closeAllConnections(); s.close(() => r()); }) };
}
