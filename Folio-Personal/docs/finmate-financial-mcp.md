# FinMate 只读金融 MCP 与投研简报

运行项目根目录下的 `Start.cmd`，用本机首位管理员登录并完成 Folio 关联。从右上角头像进入「偏好与连接 → 数据源 → 数据源与 MCP 扩展」。

## 无密钥体验

1. 选择「FinMate 演示行情」并添加。展开只读工具，选 `quote`，输入 `{"symbols":["NVDA.US","MSFT.US"]}`。过滤框可填 `map({symbol,last_done})`。
2. 演示服务通过官方 SDK 的内存传输发现和调用工具。内置报价覆盖 NVDA、AAPL、MSFT、VOO 和 QQQ 的美股代码，过滤仅预览上例、`.` 和 `.[0]`。外部服务只要声明支持 `_jq`，就会收到原始表达式，客户端不会执行 jq。
3. 在「投资助手」点深度研报，或在「研究室」选择标的后点「深度研报 · 多空辩论」。点击「本地演示」可直接查看完整样例。样例与真实快照分开生成，导出 HTML 会保留模拟标记。关闭 Zen 后才能浏览、下载报告。
4. 「跟踪指标」会打开现有的跟踪计划草稿。确认证券、阈值和时间后保存。跟踪由原有 Folio 服务执行，手动选择的 MCP 报价只用于当次报告。

## 长桥 OAuth

选择 Longbridge 全球或中国内地预设并添加，点击「前往授权」。使用打开 FinMate 的同一浏览器，在服务商页面确认行情读取权限，无需向 FinMate 输入令牌。授权完成后返回设置，点击「刷新工具」。授权需本机回调地址 `http://127.0.0.1:3000/api/finmate/oauth/callback` 可达，实际主机和端口跟随当前 FinMate 页面。

OAuth 客户端登记、PKCE 验证信息与令牌只保留在服务进程内。停用、删除、重启后需重新授权。如需撤销服务商侧授权，请在长桥账号内操作。可参考[长桥授权说明](https://open.longbridge.com/docs/mcp/authorization)及[官方 MCP 工具说明](https://github.com/longbridge/longbridge-mcp)。

## 本机配置其他服务

自定义地址和程序由启动 FinMate 的本机用户管理。将 `FINMATE_MCP_SERVERS` 设置为包含 `mcpServers` 的 JSON 字符串。也可直接使用服务器名称到配置的映射。示例使用 PowerShell 当前进程环境，不写入仓库。请先换成可信服务的实际地址或可执行文件，只保留要启用的条目。

```powershell
$env:FINMATE_MCP_SERVERS = @'
{
  "mcpServers": {
    "quotes-local": {"type":"http","url":"http://127.0.0.1:8800/mcp"},
    "quotes-https": {
      "url":"https://quotes.example.org/mcp",
      "headers":{"Authorization":"Bearer ${FINMATE_MCP_SECRET_QUOTES}"}
    },
    "finance-stdio": {
      "command":"C:\\Tools\\finance-mcp.exe",
      "args":["--read-only"],
      "env":{"PROVIDER_KEY":"${FINMATE_MCP_SECRET_QUOTES}"}
    }
  }
}
'@
.\Start.cmd
```

- `--read-only` 是示例程序的假设选项，实际参数以目标服务为准。stdio 会以当前操作系统用户身份启动本机程序，必须信任其来源。使用预装程序，避免在参数中传递凭据。
- 如需认证，通过本机凭据管理工具向启动进程注入对应的 `FINMATE_MCP_SECRET_*` 变量。HTTP 头及 stdio 环境变量只接受此类变量引用，HTTP 支持可选的 Bearer 前缀。无需凭据可省略 `headers` 或 `env`。不要把密钥放在地址、名称、参数、聊天消息或配置文件中。
- 远端采用 HTTPS Streamable HTTP，只有回环地址允许 HTTP。配置变更后重启，从「数据源」选择预设并添加。已启用的服务在重启后需刷新工具。页面显示的是最近一次发现结果，调用时会重新校验服务工具列表。
- 工具入口只允许代码白名单内的行情、财务及 Folio 只读查询。未列出的工具、显式非只读或破坏性工具会被过滤。不会注册为通用模型工具。报告需要已连接的 `quote` 或 `get_quote`，只向所选服务发送单个证券代码，日线、财务与估值仍可使用 Folio 数据源。仅有一部分真实数据时，会列出缺失项。
- 多空论据由本地规则根据同一份数据快照生成，未调用两个独立模型。离线 HTML 不含脚本或外部资源，可能包含行情和分析数字，请按需保管。
