# Japan M&A Intelligence Desk

一个零依赖的本地情报工具，目标是帮你更快抓取和筛选日本商业 / 并购信息，并直接分成“免费资料”和“付费阅读”两个内容队列。

## 现在能做什么

- 拉取日本相关新闻线索
- 按并购 / TOB / 日本商业做自动分类
- 输出中文摘要、免费角度、付费角度
- 支持单篇 URL 手动分析
- 预留 EDINET 官方开示接入位

## 本地运行

```bash
node server.js
```

启动后打开：

[http://localhost:3030](http://localhost:3030)

## 可选：启用 EDINET

EDINET 当前需要 API key。先在官方页面申请，再启动时带上环境变量：

```powershell
$env:EDINET_API_KEY="你的key"
node server.js
```

## 文件结构

- [server.js](C:\Users\nwz04\ドキュメント\SNSunyou\server.js)
- [public/index.html](C:\Users\nwz04\ドキュメント\SNSunyou\public\index.html)
- [public/app.js](C:\Users\nwz04\ドキュメント\SNSunyou\public\app.js)
- [public/styles.css](C:\Users\nwz04\ドキュメント\SNSunyou\public\styles.css)
- [docs/mvp-blueprint.md](C:\Users\nwz04\ドキュメント\SNSunyou\docs\mvp-blueprint.md)
- [docs/commercial-plan.md](C:\Users\nwz04\ドキュメント\SNSunyou\docs\commercial-plan.md)

## 你下一步最值得做的事

1. 申请 EDINET key
2. 把 `watchlist.json` 改成你真正关注的公司
3. 先用这个版本跑 7 天，看看哪类线索最容易转化成内容
4. 再决定是否要接更重的数据库和自动摘要链路
