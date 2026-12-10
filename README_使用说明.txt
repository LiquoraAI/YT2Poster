YT2Poster 2.0 使用说明
====================

1. 复制 .env.example 为 .env。
2. 在 .env 中填写 DASHSCOPE_API_KEY，默认模型为 qwen3.8-flash。
3. macOS / Linux 运行 ./start_server.sh；Windows 双击 start_server.bat。
4. 打开 http://127.0.0.1:5173/yt/。
5. 粘贴 YouTube 链接，选择内容风格和输出语言，点击“生成我的海报”。
6. 自动字幕不可用时，切换到“手动”并粘贴转录文本。
7. 点击海报中的标题或正文即可编辑；选择主题后可导出 2 倍分辨率 PNG。

生产地址：https://go.liquora.ai/yt/
完整架构、配置和部署说明见 README.md。
