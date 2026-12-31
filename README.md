# AI 面试自习室

[打开自习室](https://timersaver.github.io/agent-interview-practice/) · 简体中文，原生 HTML、CSS 和 ES 模块。无需构建。公开练习仅加载本站文件，默认不接任何判题 API。

## 使用 ChatGPT 判题

在任意题的草稿区写下回答，点击「使用 ChatGPT 判题 ↗」。浏览器把当前题、追问、作答、两条要点、参考答案和评分规则写入系统剪贴板，并另开 [ChatGPT](https://chatgpt.com/)。在新对话里粘贴，检查内容后自行发送。浏览器阻止复制时可手动全选复制，阻止新窗口时点击下方链接。评分在 ChatGPT 中查看，回到自习室仍由本人自评。

这是公开的文本复制功能。站点不读取 Google 或 ChatGPT 账号，不自动发送内容，不在网址里拼接作答，也不使用站主 API 额度。发送时使用本人 ChatGPT 的可用额度。剪贴板可能有历史记录或跨设备同步，请勿输入敏感信息。独立的站主自动判题后端仍关闭。

## 练习与同步

点题目 → 口述或写本页草稿 → 展开追问 → 查看要点 → 按需展开参考标准答案 → 自评。原来的两条要点各 30 分，题目专属设计/边界 20 分，验证 20 分。自评仍是原来的三档，不会被 AI 分数覆盖。等价正确方案可以得分。

默认深色，右上角切换至浅色，偏好保存在 `interview-ai.theme.v1`。原进度键 `interview-ai.local.v1` 保留 ID、次数、用时、评分、未完练习。旧版未完题的既有草稿可继续读取，完成该题或结束练习时清除。新输入的草稿仅当前页面有效，刷新丢弃。浏览器禁用存储时主题与进度无法跨刷新保存。

首轮同步（2026-12-31）从 `dd1f863` 的 151 题增加到 161 题。每题保留追问并增加原创口述示范、边界处理、验证和专属评价标准。搜索“工程新题”可练新增题。题目来源与延伸核对分开列出。资料为选题、事实核验和进一步阅读之用，示范解法不代表来源方观点。

- 原版 255 条索引和另 1 条未获取正文的提示均保留。[小林面试笔记](https://xiaolinnote.com/ai/) 目录与 124 条笔记页匹配，未发现新增专题页。两个微信合集和此前缺失的正文在本次云端检查中返回 403，未据此新增或声称已重读全部微信文章。
- 另增 36 条规范、项目资料和论文。重点复核了 [MCP 版本差异](https://modelcontextprotocol.io/specification/2026-07-28/changelog)、[文档授权](https://learn.microsoft.com/en-us/azure/search/search-document-level-access-overview)、[审批中断](https://docs.langchain.com/oss/python/langgraph/interrupts)、[Harness](https://openai.com/index/harness-engineering/) 和 [Agent 评测](https://www.anthropic.com/engineering/demystifying-evals-for-ai-agents)。其中 4 页在命令行直连时返回 403，已通过网页检索核对正文。
- 每三天由独立云端任务触发。不要在仓库另加重复调度。每次先读取最新 main 和线上入口，检查上述原始目录与页面中的两个合集，记录不可达项，按语义与既有题核对。无实质更新可跳过发布。
- 仅追加 `bank.js` 中的来源和新题，保留旧来源序号、题目 ID、分类、追问和要点。新题加日期 added 和 10 位小写十六进制稳定 ID。按 ID 在 `standards.js` 补答案，refs 用于延伸核对。检查证据、版本与反例，不收录个人答案、内部资料、原文摘录或推测的面经。同步更新 app.js 的两个资源版本参数和 index.html 的模块版本，避免跨版本缓存错配。
- 复核数据与代码差异，测试双主题和历史进度，通过后只做基于已验证父提交的快进。远端变更则先整合重测。当前发布入口为 main 根目录 index.html，发布后运行线上回归并核对实际资源，不能用提交成功代替上线验证。

## 验证

使用 Node.js 24.5+ 的受支持补丁版本。浏览器测试另需可加载的 Playwright、Chromium 和 OpenSSL。可在临时目录装测试依赖，并用 NODE_PATH 指向其 node_modules，CHROMIUM 可指定可执行文件。测试从仓库根目录运行。

```sh
node tests/data.mjs --baseline
node --test tests/server.mjs
node tests/site.cjs
node tests/judge.cjs
SITE=https://timersaver.github.io/agent-interview-practice/ node tests/site.cjs
```

--baseline 需要检出首次发布提交，验证旧题字段、顺序与来源没有变化。纯静态预览用 `python3 -m http.server 8080 --bind 127.0.0.1`。测试采用全新浏览器上下文和合成数据。tests/judge.cjs 仅在回环地址临时生成 TLS 测试证书，拦截登录页并替换 GitHub 与模型响应，不具备生产登录或调用能力。真实接通后，将 site.cjs 中的禁用态断言调整为仅题号跳转并复测。

## 可选的站主自动判题部署

**默认关闭**。GitHub Pages 只承载静态内容。服务端必须运行在另一独立的 HTTPS 源，公开站点的 CSP 保持 connect-src 'none'。启用后从题目页打开独立判题页，仅传题号，无跨站会话、令牌或草稿转发。授权后在该页另行输入，退出关闭会话。两站分别在本源记住主题。

1. 准备已有的、由站主管理的 HTTPS 域名和单实例 Node 主机。仅部署 server 运行文件、bank.js、standards.js、theme.js 与 theme.css。用低权限账户，代码目录只读，为 QUOTA_DB 指定仓库外私有持久目录（0700）。不要把数据库或环境文件放入网站目录。在反向代理终止 TLS，保留原始 Host 和 Origin，只转到 127.0.0.1:8787。限流登录和回调，限制请求正文 16 KiB、上游超时至少 35 秒，禁止缓存、请求正文、Cookie、Authorization 和 URL 查询串日志，关闭共享代理重试。只允许一个应用进程，不能用多副本、临时盘或公开静态服务器托管后端。
2. 在 [GitHub OAuth Apps](https://github.com/settings/developers) 新建专用 OAuth App，首页设为该 HTTPS 源，回调严格注册为该源加 `/oauth/callback`，不申请仓库、邮箱等范围。参考 [GitHub OAuth 文档](https://docs.github.com/en/apps/oauth-apps/building-oauth-apps/authorizing-oauth-apps)。仅在服务器密钥管理器注入 GITHUB_CLIENT_ID、GITHUB_CLIENT_SECRET 和 [OpenAI 项目 API 密钥](https://platform.openai.com/api-keys) OPENAI_API_KEY，限制项目权限和支出，先确认额度、数据策略和费用。不要贴到聊天、提交文件或在浏览器注入。普通配置按 server/.env.example 设置，JUDGE_ORIGIN 为纯 HTTPS 源，不含末尾斜线。
3. 获得授权后在仅供验收的后端配置 JUDGE_ENABLED=true 并运行 `node server/main.mjs`。用站主和非站主在 `/practice/212b3ad856` 验登录、跨站拒绝、真实评分、超限、失败及注销。用公开合成样本校准中文评审，记录关键事实错误漏判、等义长短答案分差、费用与端到端 P50/P95。通过后才把 app.js 的 judgeOrigin 从空串改成已验证的 HTTPS 源并再发布。停用时先停服务，再清空该值。

服务端采用随机 state、S256 PKCE、五分钟一次性浏览器绑定和 [GitHub /user](https://docs.github.com/en/rest/users/users#get-the-authenticated-user) 的不可变数字 ID 校验。只允许仓库所有者，忽略登录名，不持久化 GitHub token。单个可撤销的 30 分钟会话，重新登录或重启即使旧会话失效。Cookie 使用 __Host-、Secure、HttpOnly 和 SameSite=Lax，写请求校验 Origin、请求类型和会话 CSRF 令牌，不开放 CORS。每分钟最多 12 次登录启动。判题单并发，滚动 60 秒 4 次、24 小时 30 次，调用前原子计入 SQLite，失败也计次。数据库仅含调用时间戳。超过 3000 个 UTF-16 码元拒绝，超时 25 秒，模型拒答、截断和格式错误均不出分。浏览器按文本渲染。参考 [OWASP 会话](https://cheatsheetseries.owasp.org/cheatsheets/Session_Management_Cheat_Sheet.html) 与 [CSRF 防护](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html)。

选择 [GPT-6 Luna](https://developers.openai.com/api/docs/models/gpt-6-luna) 作为独立 API 模型。按 [标准短上下文价格](https://developers.openai.com/api/docs/pricing)，每百万输入、输出 token 分别为 0.10、0.50 美元，低于 [GPT-5.4 nano](https://developers.openai.com/api/docs/models/gpt-5.4-nano) 的 0.20、1.25 美元。按 2000 个普通输入和 800 个计费输出估算约 0.0006 美元/次，未含不同缓存、区域和托管费用。价格会变，启用前重新核对。一次 Responses 请求、低推理强度、[严格结构化输出](https://developers.openai.com/api/docs/guides/structured-outputs)，程序根据四项等级计分，示范答案取已审题库。无工具，store=false。应用不记录个人作答，但这不等于供应商零保留，参见[数据政策](https://developers.openai.com/api/docs/guides/your-data)。[官方延迟指南](https://developers.openai.com/api/docs/guides/latency-optimization)建议按实际负载测量，超时时限不是实测响应时间。
