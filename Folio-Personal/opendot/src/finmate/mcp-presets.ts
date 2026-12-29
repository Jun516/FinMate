import { z } from 'zod';

// Only local operators may supply processes, destinations or environment names.
// The browser selects a preset by key; it cannot read or change its credentials.
const entry = z.union([
  z.strictObject({
    type: z.enum(['http', 'streamable-http']).optional(),
    url: z.string().max(1024),
    headers: z.record(z.string(), z.string()).default({}),
  }),
  z.strictObject({
    type: z.literal('stdio').optional(),
    command: z.string().min(1).max(1024),
    args: z.array(z.string().max(1024)).max(40).default([]),
    env: z.record(z.string(), z.string()).default({}),
  }),
]);
export type Preset = {
  key: string;
  label: string;
  transport: 'http' | 'stdio' | 'demo';
  oauth: boolean;
  url?: string;
  headers?: Record<string, string>;
  stdio?: { command: string; args: string[]; env: Record<string, string> };
};
const presets = new Map<string, Preset>();
const sensitive = new Set<string>();
export function hasCredential(text: string) {
  return (
    [...sensitive].some((s) => s && text.includes(s)) ||
    /(?:bearer\s+\S+|-----BEGIN [A-Z ]*PRIVATE KEY|sk-[a-z0-9_-]{18,}|gh[pousr]_[a-z0-9]{18,}|eyJ[\w-]+\.[\w-]+\.[\w-]+)/i.test(
      text,
    )
  );
}

const secretEnv = new Map<string, string>();
for (const k of Object.keys(process.env)) {
  if (!/^FINMATE_MCP_SECRET_[A-Z0-9_]+$/.test(k)) continue;
  const value = process.env[k];
  if (value) {
    secretEnv.set(k, value);
    sensitive.add(value);
  }
  delete process.env[k];
}
function resolveVars(vars: Record<string, string>, http: boolean) {
  return Object.fromEntries(
    Object.entries(vars).map(([key, template]) => {
      if (
        !/^[a-zA-Z][\w-]{0,63}$/.test(key) ||
        (http && !/^(authorization|x-[a-z0-9-]+|api-key)$/i.test(key))
      )
        throw Error();
      const m = /^(Bearer )?\$\{(FINMATE_MCP_SECRET_[A-Z0-9_]+)\}$/.exec(
        template,
      );
      const value = m && secretEnv.get(m[2]);
      if (!value || /[\r\n\0]/.test(value)) throw Error();
      return [key, (m?.[1] || '') + value];
    }),
  );
}

presets.set('demo', {
  key: 'demo',
  label: 'FinMate 演示行情',
  transport: 'demo',
  oauth: false,
});
for (const suffix of ['com', 'cn']) {
  const key = 'longbridge-' + suffix;
  presets.set(key, {
    key,
    label: 'Longbridge · ' + (suffix === 'cn' ? '中国内地' : '全球'),
    transport: 'http',
    oauth: true,
    url: 'https://mcp.longbridge.' + suffix,
  });
}
const raw = process.env.FINMATE_MCP_SERVERS;
delete process.env.FINMATE_MCP_SERVERS;
let configIssue = '';
if (raw) {
  try {
    const obj = JSON.parse(raw);
    const conf = z.record(z.string(), z.unknown()).parse(obj.mcpServers ?? obj);
    for (const [key, value] of Object.entries(conf)) {
      try {
        if (
          !/^[\p{L}\d._-]{1,48}$/u.test(key) ||
          presets.has(key) ||
          presets.size >= 23 ||
          hasCredential(key)
        )
          throw Error();
        const item = entry.parse(value);
        if ('url' in item) {
          const url = new URL(item.url);
          const local = ['localhost', '127.0.0.1', '[::1]'].includes(
            url.hostname,
          );
          if (
            (url.protocol !== 'https:' &&
              !(url.protocol === 'http:' && local)) ||
            url.username ||
            url.password ||
            url.search ||
            url.hash ||
            hasCredential(item.url)
          )
            throw Error();
          presets.set(key, {
            key,
            label: key,
            oauth: false,
            transport: 'http',
            url: url.href,
            headers: resolveVars(item.headers, true),
          });
        } else {
          if (
            hasCredential(JSON.stringify([item.command, item.args])) ||
            /[\r\n\0]/.test(item.command) ||
            item.args.some((v) =>
              /\$\{|--(token|password|secret|api-key|access-token)\b/i.test(v),
            )
          )
            throw Error();
          presets.set(key, {
            key,
            label: key,
            oauth: false,
            transport: 'stdio',
            stdio: {
              command: item.command,
              args: item.args,
              env: resolveVars(item.env, false),
            },
          });
        }
      } catch {
        configIssue = '部分本机 MCP 预设无效或缺少环境变量，已跳过。';
      }
    }
  } catch {
    configIssue = '无法解析本机 FINMATE_MCP_SERVERS，请检查 JSON 配置。';
  }
}
export const getPreset = (key: string) => presets.get(key);
export function publicPresets() {
  return {
    presets: [...presets.values()].map(({ key, label, transport, oauth }) => ({
      key,
      label,
      transport,
      oauth,
    })),
    configIssue,
  };
}
