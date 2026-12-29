import { randomUUID } from 'node:crypto';
import {
  auth,
  type OAuthClientProvider,
} from '@modelcontextprotocol/sdk/client/auth.js';
import type {
  OAuthClientInformationMixed,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import type { FetchLike } from '@modelcontextprotocol/sdk/shared/transport.js';

// Only the built-in Longbridge presets participate in OAuth discovery. Neither
// custom endpoints nor a tool result can redirect the browser or token exchange.
function trusted(input: URL | string) {
  const url = new URL(input);
  if (
    url.protocol !== 'https:' ||
    url.username ||
    url.password ||
    url.port ||
    !/(^|\.)longbridge\.(com|cn)$/.test(url.hostname)
  )
    throw Error('授权地址不受信任');
  return url;
}
export const longbridgeFetch: FetchLike = async (input, init) => {
  const url = trusted(input);
  const timeout = AbortSignal.timeout(12000);
  const signal = init?.signal
    ? AbortSignal.any([init.signal, timeout])
    : timeout;
  const response = await fetch(url, { ...init, signal, redirect: 'error' });
  // The SDK otherwise defaults to requesting every scope advertised by the
  // protected resource, including order submission. Market data needs no trade grants.
  if (
    response.ok &&
    url.pathname.includes('/.well-known/oauth-protected-resource')
  ) {
    const metadata = (await response.json()) as Record<string, unknown>;
    if (Array.isArray(metadata.scopes_supported))
      metadata.scopes_supported = metadata.scopes_supported.filter((s) =>
        /^(quote|market|market_data)(\.read)?$/.test(s),
      );
    return Response.json(metadata);
  }
  return response;
};

export class MarketAuthorization implements OAuthClientProvider {
  private client?: OAuthClientInformationMixed;
  private credentials?: OAuthTokens;
  private verifier?: string;
  private nonce = '';
  private expires = 0;
  private url?: string;
  private loading = false;
  constructor(
    readonly redirectUrl: string,
    private readonly serverUrl: string,
  ) {}
  get clientMetadata() {
    return {
      client_name: 'FinMate Market Research',
      redirect_uris: [this.redirectUrl],
      grant_types: ['authorization_code', 'refresh_token'],
      response_types: ['code'],
      token_endpoint_auth_method: 'none',
    };
  }
  clientInformation() {
    return this.client;
  }
  saveClientInformation(info: OAuthClientInformationMixed) {
    this.client = info;
  }
  tokens() {
    return this.credentials;
  }
  saveTokens(tokens: OAuthTokens) {
    this.credentials = tokens;
  }
  saveCodeVerifier(v: string) {
    this.verifier = v;
  }
  codeVerifier() {
    if (!this.verifier) throw Error('请重新授权');
    return this.verifier;
  }
  state() {
    this.nonce = randomUUID();
    return this.nonce;
  }
  redirectToAuthorization(url: URL) {
    trusted(url);
    if (
      url.searchParams.get('state') !== this.nonce ||
      url.searchParams.get('code_challenge_method') !== 'S256'
    )
      throw Error('缺少安全授权参数');
    this.url = url.href;
    this.expires = Date.now() + 300000;
  }
  invalidateCredentials(
    scope: 'all' | 'tokens' | 'client' | 'verifier' | 'discovery',
  ) {
    if (scope === 'all' || scope === 'tokens') this.credentials = undefined;
    if (scope === 'all' || scope === 'client') this.client = undefined;
    if (scope === 'all' || scope === 'verifier') this.verifier = undefined;
  }
  async start() {
    this.url = undefined;
    this.credentials = undefined;
    await auth(this, { serverUrl: this.serverUrl, fetchFn: longbridgeFetch });
    if (!this.url) throw Error('无法创建授权链接');
    return { url: this.url };
  }
  matches(state: string) {
    return (
      !this.loading &&
      !!this.verifier &&
      this.nonce === state &&
      this.expires > Date.now()
    );
  }
  async finish(state: string, code: string) {
    if (!this.matches(state)) throw Error('授权已过期，请重新开始');
    this.loading = true;
    this.expires = 0;
    this.url = undefined;
    try {
      const result = await auth(this, {
        serverUrl: this.serverUrl,
        authorizationCode: code,
        fetchFn: longbridgeFetch,
      });
      if (result !== 'AUTHORIZED' || !this.credentials)
        throw Error('授权未完成');
    } finally {
      this.verifier = undefined;
      this.nonce = '';
      this.loading = false;
    }
  }
}

// Enter the local origin first. A subsequent same-origin POST carries OpenDot's
// SameSite=Strict cookie, so the callback is subject to the usual owner checks.
export function callbackPage(nonce: string) {
  return `<!doctype html><html lang="zh-CN"><meta charset="utf-8"><meta name="referrer" content="no-referrer">
<title>FinMate · 长桥授权</title><h2>FinMate</h2><p id="msg">正在确认只读行情授权…</p>
<script nonce="${nonce}">
const p=new URLSearchParams(location.search);
history.replaceState(null,'',location.pathname);
const out = document.getElementById('msg');
if(!p.has('state') || !p.has('code')) out.textContent='授权未完成。请返回设置重试。';
else fetch('/api/finmate/call',{method:'POST',credentials:'same-origin',headers:{'Content-Type':'application/json'},
  body:JSON.stringify({op:'mcpFinish',args:{code:p.get('code'),state:p.get('state')}})})
  .then(r=>r.json()).then(v=>{out.textContent=v.data?'授权成功。请关闭此页，返回数据源设置并刷新工具。':'授权未完成，请在原浏览器登录并重新授权。'})
  .catch(()=>{out.textContent='本机服务未响应，请返回设置重试。'});
</script></html>`;
}
