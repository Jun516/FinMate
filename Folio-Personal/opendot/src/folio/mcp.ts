/**
 * Optional stdio MCP adapter. Never boot the main OpenDot process here.
 * The token grants only the currently shared structured investment snapshot.
 */
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { pathToFileURL } from 'node:url';
import { querySchema, toolInfo } from './protocol.js';

// Shared by the stdio snapshot adapter and the in-process FinMate demo.
// Importing this module must never attach a transport to OpenDot's stdin.
export const readOnlyAnnotations = {
  readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: false,
} as const;
export const readOnlyServer = (name: string) => new McpServer({ name, version: '1.0.0' });

async function main() {
  const token = process.env.FOLIO_READ_TOKEN ?? '';
  const port = Number(process.env.FOLIO_READ_PORT || 3000);
  if (!/^[a-f0-9]{64}$/.test(token) || !Number.isInteger(port) || port < 1 || port > 65535) {
    throw new Error('Configure FOLIO_READ_TOKEN and FOLIO_READ_PORT.');
  }
  const server = readOnlyServer('folio-personal-readonly');
  for (const [name, description] of Object.entries(toolInfo)) {
    server.registerTool(name,{
      description, inputSchema:querySchema.shape.args.shape,
      annotations: readOnlyAnnotations,
    }, async args => {
      const q = querySchema.safeParse({ name,args });
      const fail = (text:string) => ({ isError:true, content:[{ type:'text' as const,text }] });
      if (!q.success) return fail('Invalid filters.');
      try {
        const response = await fetch(`http://127.0.0.1:${port}/api/folio/mcp`,{
          method:'POST', redirect:'error', signal:AbortSignal.timeout(8000),
          headers:{ Authorization:`Bearer ${token}`,'Content-Type':'application/json' },
          body:JSON.stringify(q.data),
        });
        if (!response.ok) return fail('Snapshot unavailable. Check the pairing and read-only permission.');
        const data = await response.json();
        return { content:[{ type:'text' as const, text:JSON.stringify(data) }] };
      } catch { return fail('The local companion is offline.'); }
    });
  }
  await server.connect(new StdioServerTransport());
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  void main().catch(() => {
    console.error('Cannot start FinMate MCP. Verify the local read-only configuration.');
    process.exitCode = 1;
  });
}
