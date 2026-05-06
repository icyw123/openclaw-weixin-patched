# openclaw-weixin-patched

[`@tencent-weixin/openclaw-weixin`](https://www.npmjs.com/package/@tencent-weixin/openclaw-weixin) 的私有补丁版。出发点：

- openclaw 2026.5.4 + Node v25 组合下，原版在网关进程里跑不起来（两个独立 issue，见下表）
- 微信渠道没有 `editMessage`，无法做 Telegram 那种"占位 → edit 替换"的 block streaming；用"先发占位 → 再发完整回复"的两条消息近似

> 上游 README 的安装/接口协议/CDN 流程仍然适用，已保留为 [`UPSTREAM-README.md`](./UPSTREAM-README.md) / [`UPSTREAM-README.zh_CN.md`](./UPSTREAM-README.zh_CN.md)。

## 与上游的差异

基于 upstream `2.4.1` 打三个本地补丁：

| 类型 | 说明 |
|------|------|
| `fix(api)` | 删除 `buildHeaders` 里手工塞的 `Content-Length`，让 undici 自己计算。绕过 openclaw bundled undici 8.2.0 在 `processHeader` 中对出站 Content-Length 的严格校验（`UND_ERR_INVALID_ARG`）|
| `fix(runtime)` | `pluginRuntime` 单例改为挂在 `globalThis.__openclawWeixinPluginRuntime__`。原版模块作用域单例在 host 把 `register()` 和后续 `import("./monitor/monitor.js")` 解析为两个独立 module 实例时会失效，表现为 `Weixin runtime initialization timeout` + 指数退避重启循环 |
| `feat(messaging)` | 在 `withReplyDispatcher` 调用前先发一条 `thinking...` 客服消息，dispatch 跑完再正常发完整回复。失败仅 warn 不阻塞主流程 |

完整 commit 历史：`git log --oneline upstream/v2.4.1..main`。

## 安装到 openclaw

```bash
openclaw plugins install git+ssh://git@github.com:icyw123/openclaw-weixin-patched.git#v2.4.1-patched.1 --force --pin
openclaw gateway restart
```

`--pin` 会把当前 commit hash 写进 `~/.openclaw/plugins/installs.json`，`plugins update --all` 不会无端覆盖。包名（`@tencent-weixin/openclaw-weixin`）和 pluginId（`openclaw-weixin`）保持上游一致，所以 `openclaw.json` / channel 配置完全不用动。

## 验证补丁是否落地

```bash
grep -c 'thinking...' \
  ~/.openclaw/npm/node_modules/@tencent-weixin/openclaw-weixin/dist/src/messaging/process-message.js   # ≥ 1

grep -c '__openclawWeixinPluginRuntime__' \
  ~/.openclaw/npm/node_modules/@tencent-weixin/openclaw-weixin/dist/src/runtime.js                      # ≥ 3

grep -c '"Content-Length"' \
  ~/.openclaw/npm/node_modules/@tencent-weixin/openclaw-weixin/dist/src/api/api.js                      # 0
```

启动后 `~/.openclaw/logs/gateway.log` 里有 `weixin monitor started` 即正常。

## Tag 约定

| Tag | 含义 |
|-----|------|
| `upstream/vX.Y.Z` | 标记某次上游 pristine import 的 commit；rebase 用 |
| `vX.Y.Z-patched.N` | 上游 X.Y.Z 加上本仓库补丁的第 N 个发布；openclaw 安装锁这个 |

## 上游升级流程

上游发了新版本（比如 `2.4.2`）时：

```bash
cd ~/Projects/openclaw-weixin-patched

# 1. 在 detached HEAD 上准备新的 pristine 基线
git checkout --detach upstream/v2.4.1
rsync -a --delete --exclude='.git' --exclude='node_modules' --exclude='*.orig' \
  ~/.openclaw/npm/node_modules/@tencent-weixin/openclaw-weixin/  ./
# 上一步前提：先用官方源装一次新版本到 ~/.openclaw 拿 pristine
git add -A && git commit -m "Import @tencent-weixin/openclaw-weixin@2.4.2 (pristine upstream)"
git tag upstream/v2.4.2

# 2. 把三个补丁 rebase 到新基线
git checkout main
git rebase upstream/v2.4.2          # 按提示处理冲突

# 3. 发布新 patched tag
git tag v2.4.2-patched.1
git push --tags origin main

# 4. 让本机切到新版本
openclaw plugins install git+ssh://git@github.com:icyw123/openclaw-weixin-patched.git#v2.4.2-patched.1 --force --pin
openclaw gateway restart
```

## 应该上报上游的 issue

补丁 1 和补丁 2 本质上都是上游问题：
- (a) `buildHeaders` 不该手工塞 `Content-Length`，新版 undici 拒收
- (b) 模块作用域单例在 openclaw 多实例 loader 下不可靠

哪天上游修了，本仓库相应补丁直接 drop 即可。

## License

继承上游 MIT，见 [`LICENSE`](./LICENSE)。新增的 fork 改动同样遵循 MIT。
