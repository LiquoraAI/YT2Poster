# YT2Poster 2.0.20

[**在线试用 YT2Poster ↗**](https://go.liquora.ai/yt/)　·　[反馈问题](https://github.com/LiquoraAI/YT2Poster/issues/new)

欢迎用一段你有权处理、带字幕的 YouTube 视频试试。选择「社媒故事」或「技术笔记」，预览后可以换主题并导出 PNG。字幕会发送至阿里云百炼，请勿提交敏感内容。

将 YouTube 视频转化为可分享的内容海报。基于 FastAPI、React、TypeScript 和阿里云百炼 Token Plan，使用 **DeepSeek V4.1 Flash**。

![YT2Poster 2.0.11 在线编辑器，左侧选择语言和风格，右侧预览海报](docs/screenshots/editor.png)

## 海报样例

同一段演示文案，分别套用科技蓝和草本绿主题。截图使用线上 2.0.11 的界面和示例数据，视频地址为占位符。

| 科技蓝 | 草本绿 |
| :---: | :---: |
| ![科技蓝主题，深色背景与蓝色编号](docs/screenshots/tech.png) | ![草本绿主题，浅色背景与绿色编号](docs/screenshots/botanical.png) |

## 功能

- 支持 watch、youtu.be、Shorts、Embed 和 Live 链接
- 自动读取标题、频道、封面与发布日期，海报按北京时间显示到日
- 自动获取视频字幕并选择可用的语言和字幕轨道
- 长字幕分段提炼后汇总，不静默截断
- 社媒故事与技术笔记按重要性精选 5–7 个故事或话题。只有第 8 个故事提供独立且重要的新信息时才保留。长视频中文摘要目标不超过 50 字，中文正文前 3 篇约 170–200 字，第 4 篇约 120–150 字，第 5 篇起约 80–120 字，突出真实转折、关键数字及其比较基准，保留影响结论的限定条件
- 社媒故事从字幕中的具体场景、动作和反差切入，用自然的语言重述视频内容
- DeepSeek V4.1 Flash 结构化 JSON 输出
- 中文或英文输出，支持复制海报文案
- 科技蓝、草本绿、皮革棕和云缎灰四套 Liquora Chatbot 色系，2 倍分辨率 PNG 导出
- 历史海报按浏览器暂存 7 天，支持重新打开和下载，可将内容和 PNG 保存到火山引擎 TOS
- API Key 仅保存在服务端，视频封面通过同源代理加载
- 统一 `/yt/` 部署路径、受控错误响应和 AI 接口 Nginx 限流

## 技术结构

```text
server/
  main.py                 FastAPI 入口、API 路由与静态页面服务
  config.py               服务端环境配置
  models.py               Pydantic 请求与响应模型
  services/youtube.py     视频信息、字幕与封面
  services/ai.py          长文本处理与 DeepSeek 结构化生成
web/
  src/                    React + TypeScript 单页应用
  vite.config.ts          /yt/ 基础路径与开发代理
deploy/
  nginx-yt.conf           go.liquora.ai/yt 反向代理与限流
  yt2poster.service       Linux systemd 服务
```

## 本地运行

要求 Python 3.10+、Node.js 20+ 和 npm。

1. 创建配置文件：

   ```bash
   cp .env.example .env
   ```

2. 在 `.env` 填入 `DASHSCOPE_API_KEY`。不要将该文件提交到 Git。

3. macOS / Linux：

   ```bash
   chmod +x start_server.sh
   ./start_server.sh
   ```

   Windows：双击 `start_server.bat`。

4. 打开 <http://127.0.0.1:5173/yt/>。

也可以手动运行：

```bash
python3.12 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
uvicorn server.main:app --reload --port 8765

cd web
npm install
npm run dev
```

## 配置

| 变量 | 默认值 | 用途 |
| --- | --- | --- |
| `DASHSCOPE_API_KEY` | 无 | 阿里云百炼 Token Plan 密钥，必填 |
| `DASHSCOPE_BASE_URL` | 北京 Token Plan OpenAI 兼容端点 | 模型接口 |
| `YOUTUBE_API_KEY` | 空 | 可选，优先通过 YouTube Data API 获取发布日期 |
| `ARTIFACT_STORAGE` | `local` | 历史存储后端，可用 `local` 或 `tos` |
| `ARTIFACT_LOCAL_DIR` | 项目内 `.artifacts` | 本地暂存目录 |
| `TOS_ENDPOINT`、`TOS_REGION`、`TOS_BUCKET` | 空 | TOS 服务地址、地域和用于暂存的私有桶 |
| `TOS_ACCESS_KEY_ID`、`TOS_SECRET_ACCESS_KEY` | 空 | 服务端 TOS 凭据 |
| `TOS_ARTIFACT_PREFIX` | `yt2poster` | 海报历史使用的独立对象前缀 |
| `PUBLIC_BASE_PATH` | `/yt` | 前端和 API 公共路径 |
| `ALLOWED_ORIGINS` | 生产域名与本地 Vite | CORS 来源 |
| `MAX_TRANSCRIPT_CHARS` | `160000` | 单次使用的最大字幕字符数，超出时自动截取开头部分，缓存保留全文 |
| `TRANSCRIPT_CACHE_DIR` | 项目内 `.transcript-cache` | 服务端 SQLite 字幕缓存目录，须对运行用户可写 |

长视频会先分段提取候选故事，再合并重复话题，按重要性精选最多 8 个故事。素材不足时可以少于 5 个。分段笔记超限时仅将该段对半拆分重试一次，海报输出超限时改为最多 5 个故事重试一次。

字幕缓存按 YouTube 视频 ID 共用，重启后仍有效。只缓存成功的字幕，最多保留最近写入的 512 条。
使用 systemd 部署时，服务示例使用 `StateDirectory=yt2poster`，缓存位于 `/var/lib/yt2poster/transcripts`。
YouTube 拦截会以 `TRANSCRIPT_REQUEST_BLOCKED` 记录在服务的警告日志中，可用
`journalctl -u yt2poster --grep TRANSCRIPT_REQUEST_BLOCKED` 查询。

默认模型端点：

```text
https://token-plan.cn-beijing.maas.aliyuncs.com/compatible-mode/v1
```

## 生产部署

应用目标是 `https://go.liquora.ai/yt/`。

1. 将项目放在 `/opt/yt2poster`，创建 `.env` 并配置生产密钥。设置 `ARTIFACT_STORAGE=tos` 和上述 TOS 参数，凭据需能列出前缀并写入、读取该前缀的私有对象。
2. 安装后端依赖并构建前端：

   ```bash
   python3.12 -m venv .venv
   .venv/bin/pip install -r requirements.txt
   cd web && npm ci && npm run build
   ```

3. 按实际服务器用户、目录和现有 HTTPS 配置调整 `deploy/yt2poster.service` 与 `deploy/nginx-yt.conf`。保留 `/yt/api/v1/artifacts/…/image` 的 20 MiB PNG 上传限额。
4. 启动 `yt2poster.service`，将 Nginx 的 `limit_req_zone` 放到 `http` 上下文，并把两个 `location` 和重定向规则合并到现有 `go.liquora.ai` HTTPS server。不要新建重复 server 或覆盖现有证书配置。
5. 执行 `nginx -t` 后再 reload，并验证页面、静态资源、健康接口、字幕和 AI 生成。

健康检查：`GET /yt/api/v1/health`。API 文档：`/yt/api/docs`。

## 注意

- 自动获取公开字幕不需要 Google API Key。字幕获取依赖视频是否提供字幕以及服务器能否访问 YouTube。
- 历史归属取决于当前浏览器的 Cookie。每张海报从生成起满 7 天即停止访问，TOS 随后的过期任务会删除对象。清除 Cookie 后无法再访问原历史。
- 视频字幕会发送到阿里云百炼，请仅处理有权使用的视频，并遵守原视频版权及模型服务条款。
- AI 生成内容可能有误，海报保留原视频链接，发布前应人工核对。
