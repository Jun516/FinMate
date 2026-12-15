# FinMate · 个人投资助手

FinMate 把 Folio 的行情、财报与组合分析接入 OpenDot 的个人目标和消息渠道。你可以从一次持仓对比开始，把想继续观察的变化设成跟踪计划，在收到提醒后查看证据并记录判断。

> 🚀 **在线体验（静态演示）**：<https://finmate.socialqiu.top>
>
> 浏览器直接打开，使用内置示例数据，无需安装；刷新后数据重置，请勿输入真实凭据。

![FinMate 静态演示中的行情与模拟交易页面](FinMate-Web-Demo/images/6-market.png)

## 选择使用方式

| 想做什么 | 入口 | 数据与运行方式 |
| --- | --- | --- |
| 快速体验交互 | [在线演示](https://finmate.socialqiu.top) · [本地静态版](FinMate-Web-Demo/README.md) | 浏览器内置示例数据，刷新后重置 |
| 使用自己的持仓和跟踪计划 | [本机工作台](Folio-Personal/README.md) | 本机服务读取已授权的数据源和本地记录 |
| 了解集成方式 | [架构与数据说明](Folio-Personal/docs/unified.md) | 介绍投研引擎、账号、消息授权和模拟撮合 |

## 静态演示

下载仓库后，双击 [FinMate-Web-Demo/site/index.html](FinMate-Web-Demo/site/index.html)。可以试着比较苹果和微软的持仓影响、调整假设跌幅，再到行情交易页体验模拟买卖。

也可以直接访问已部署的在线版本：<https://finmate.socialqiu.top>。

在静态托管平台上，将发布目录设为 `FinMate-Web-Demo/site`，构建命令留空。也可以将该目录中的 `index.html` 直接放到站点根目录。页面已内嵌脚本、样式和插画。行情、问答与消息渠道均为演示，勿输入真实凭据。

## Windows 本机工作台

1. 准备 Node.js 20 或更高版本及 npm。首次启动需要联网安装项目依赖。
2. 双击 [Folio-Personal/Start.cmd](Folio-Personal/Start.cmd)，等待浏览器打开 [本机工作台](http://127.0.0.1:3000/finmate)。
3. 使用本机初始管理员账号登录，首次使用按提示确认资料关联。行情、研究模型和私聊通知可分别配置。

运行期间保持终端打开，按 `Ctrl+C` 停止服务。模拟交易使用虚拟资金，不会发出实盘委托。本机版仍待运行验证。

## 源码与上游项目

- [Folio 投研引擎](Folio-Personal/folio/) 和 [OpenDot 个人助手](Folio-Personal/opendot/) 保留各自的源码和上游说明。
- [统一前端](Folio-Personal/opendot/web/src/finmate/) 与 [服务接口](Folio-Personal/opendot/src/finmate/) 负责工作台交互、账户和消息联动。
- [演示源文件](FinMate-Web-Demo/studio/) 与 [预览图](FinMate-Web-Demo/images/) 用于独立的静态版本。

仓库保留 [OpenDot 许可](Folio-Personal/opendot/LICENSE) 与 [Folio 技能许可](Folio-Personal/folio/skills/LICENSE)。各项上游代码、素材和数据服务适用各自的使用条款。
