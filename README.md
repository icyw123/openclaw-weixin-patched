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

先在本机 clone 这个 repo（脚本会用本地路径，不能直接装 git URL，原因见下）：

```bash
git clone git@github.com:icyw123/openclaw-weixin-patched.git ~/Projects/openclaw-weixin-patched
cd ~/Projects/openclaw-weixin-patched
./scripts/install-locally.sh
```

包名（`@tencent-weixin/openclaw-weixin`）和 pluginId（`openclaw-weixin`）保持上游一致，所以 `openclaw.json` / channel 配置完全不用动。

### 脚本在做什么 / 为什么不能一行装

`openclaw plugins install` 的 help 文本写支持 git URL，但实际实现拒收（`unsupported npm spec: URLs are not allowed`）。又因为本地路径安装走「复制文件」而不是「`npm install`」，`zod` / `qrcode-terminal` 这两个 runtime deps 不会被装，启动时会 `Cannot find module 'zod'`。所以脚本做四件事：

1. `openclaw plugins install <repo-path> --force --pin` —— 把 fork 复制到 `~/.openclaw/extensions/openclaw-weixin/`
2. 在 install 目录里 `npm install qrcode-terminal zod` —— 补上 runtime deps
3. 重建 `node_modules/openclaw` 这个 peerDependency symlink —— 它会被上一步的 `npm install` 误删
4. `openclaw gateway restart`

之后想刷新补丁：`git pull && ./scripts/install-locally.sh` 再跑一次即可。

## 验证补丁是否落地

```bash
PLUG=~/.openclaw/extensions/openclaw-weixin
grep -c 'thinking\.\.\.'    "$PLUG/dist/src/messaging/process-message.js"   # ≥ 1
grep -c 'RUNTIME_KEY'       "$PLUG/dist/src/runtime.js"                     # ≥ 1
grep -c '"Content-Length"'  "$PLUG/dist/src/api/api.js"                     # 0
```

启动后 `~/.openclaw/logs/gateway.log` 里有：

- `http server listening (3 plugins: memory-core, openclaw-weixin, telegram; ...)` —— 数字应该是 3，不是 2
- `[openclaw-weixin] weixin monitor started` —— monitor 进入 long-poll 循环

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
git checkout v2.4.2-patched.1
./scripts/install-locally.sh
```

## 应该上报上游的 issue

针对 `@tencent-weixin/openclaw-weixin`：
- (a) `buildHeaders` 不该手工塞 `Content-Length`，新版 undici 拒收
- (b) 模块作用域单例在 openclaw 多实例 loader 下不可靠

针对 `openclaw` 本身（让脚本变啰嗦的根源）：
- (c) `openclaw plugins install --help` 写支持 git URL，实际实现拒收（`unsupported npm spec: URLs are not allowed`）
- (d) 本地路径安装应该自动跑 `npm install` 处理 `dependencies`，否则任何 fork/魔改都装不起来；现在缺 `zod` 直接 plugin 加载失败
- (e) 在 install 目录跑 `npm install` 会清掉 host 自己建的 peerDependency symlink (`node_modules/openclaw`)，应该在 `package.json` 写明 `openclaw` 是 peerDep 而不是真正物理放进 node_modules

哪天上游修了 (a)(b)，本仓库相应补丁直接 drop；(c)(d)(e) 修了 `scripts/install-locally.sh` 就能简化成一两行。

## License

继承上游 MIT，见 [`LICENSE`](./LICENSE)。新增的 fork 改动同样遵循 MIT。
