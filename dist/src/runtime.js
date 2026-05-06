import { logger } from "./util/logger.js";
const RUNTIME_KEY = "__openclawWeixinPluginRuntime__";
function getStored() {
    return globalThis[RUNTIME_KEY] ?? null;
}
function setStored(value) {
    globalThis[RUNTIME_KEY] = value;
}
export function setWeixinRuntime(next) {
    setStored(next);
    logger.info(`[runtime] setWeixinRuntime called, runtime set successfully (globalThis)`);
}
export function getWeixinRuntime() {
    const pluginRuntime = getStored();
    if (!pluginRuntime) {
        throw new Error("Weixin runtime not initialized");
    }
    return pluginRuntime;
}
const WAIT_INTERVAL_MS = 100;
const DEFAULT_TIMEOUT_MS = 10_000;
export async function waitForWeixinRuntime(timeoutMs = DEFAULT_TIMEOUT_MS) {
    const start = Date.now();
    while (!getStored()) {
        if (Date.now() - start > timeoutMs) {
            throw new Error("Weixin runtime initialization timeout");
        }
        await new Promise((resolve) => setTimeout(resolve, WAIT_INTERVAL_MS));
    }
    return getStored();
}
export async function resolveWeixinChannelRuntime(params) {
    if (params.channelRuntime) {
        logger.debug("[runtime] channelRuntime from gateway context");
        return params.channelRuntime;
    }
    const pr = getStored();
    if (pr) {
        logger.debug("[runtime] channelRuntime from register() global");
        return pr.channel;
    }
    logger.warn("[runtime] no channelRuntime on ctx and no global runtime yet; waiting for register()");
    const waited = await waitForWeixinRuntime(params.waitTimeoutMs ?? DEFAULT_TIMEOUT_MS);
    return waited.channel;
}
//# sourceMappingURL=runtime.js.map
