import fs from 'node:fs/promises';
import path from 'node:path';
import { HttpsProxyAgent } from 'https-proxy-agent';

const IP_HISTORY_FILE = path.resolve('output', 'ip_history.txt');

/**
 * Cấu hình Proxy mặc định (Tương thích ProxyNo1 & HTTP/SOCKS5 chuẩn)
 */
export const DEFAULT_PROXY_CONFIG = {
    enabled: false,
    url: '', // vd: proxy.proxyno1.com:12345 hoặc 103.74.120.5:8080
    username: '',
    password: '',
    api_key: '', // API key xoay IP của ProxyNo1 hoặc nhà cung cấp
    change_ip_url: 'https://app.proxyno1.com/api/change-key-ip/{api_key}',
    last_ip: null
};

/**
 * Đọc cấu hình Proxy từ file (ưu tiên proxy.json hoặc config.json)
 */
export async function loadProxyConfigFromFile() {
    try {
        const raw = await fs.readFile(path.resolve('proxy.json'), 'utf8');
        return JSON.parse(raw);
    } catch {
        try {
            const rawConfig = await fs.readFile(path.resolve('config.json'), 'utf8');
            const parsed = JSON.parse(rawConfig);
            return parsed.proxy_config || DEFAULT_PROXY_CONFIG;
        } catch {
            return DEFAULT_PROXY_CONFIG;
        }
    }
}


/**
 * Tạo cấu hình Proxy cho Playwright Browser Context (Hỗ trợ 4-part ip:port:user:pass, url kèm auth, socks5, http)
 */
export function getPlaywrightProxy(proxyConfig) {
    if (!proxyConfig || !proxyConfig.enabled || !proxyConfig.url) return undefined;

    let raw = proxyConfig.url.trim();
    let server = raw;
    let username = proxyConfig.username || '';
    let password = proxyConfig.password || '';

    // 1. Xử lý định dạng 4 phần: ip:port:username:password
    const parts = raw.split(':');
    if (parts.length === 4 && !raw.includes('@') && !raw.includes('//')) {
        server = `http://${parts[0]}:${parts[1]}`;
        username = username || parts[2];
        password = password || parts[3];
    } else if (raw.includes('@')) {
        // 2. Xử lý định dạng http://user:pass@host:port
        try {
            const urlObj = new URL(raw.startsWith('http') || raw.startsWith('socks5') ? raw : `http://${raw}`);
            server = `${urlObj.protocol}//${urlObj.host}`;
            username = username || urlObj.username;
            password = password || urlObj.password;
        } catch {}
    } else if (!server.startsWith('http://') && !server.startsWith('https://') && !server.startsWith('socks5://')) {
        server = `http://${server}`;
    }

    const res = { server };
    if (username) res.username = username;
    if (password) res.password = password;

    return res;
}

/**
 * Tạo Proxy Agent cho node-fetch
 */
export function getProxyAgent(proxyConfig) {
    if (!proxyConfig || !proxyConfig.url) return null;
    const pw = getPlaywrightProxy({ ...proxyConfig, enabled: true });
    if (!pw) return null;

    let fullUrl = pw.server;
    if (pw.username && pw.password) {
        try {
            const u = new URL(pw.server);
            u.username = pw.username;
            u.password = pw.password;
            fullUrl = u.toString();
        } catch {
            fullUrl = pw.server.replace('://', `://${pw.username}:${pw.password}@`);
        }
    }

    return new HttpsProxyAgent(fullUrl);
}


import https from 'node:https';
import http from 'node:http';

function httpGetJson(targetUrl, agent = null, timeoutMs = 8000) {
    return new Promise((resolve, reject) => {
        const client = targetUrl.startsWith('https') ? https : http;
        const options = { timeout: timeoutMs };
        if (agent) options.agent = agent;

        const req = client.get(targetUrl, options, (res) => {
            let data = '';
            res.on('data', chunk => data += chunk);
            res.on('end', () => {
                try {
                    resolve(JSON.parse(data));
                } catch {
                    resolve({ text: data });
                }
            });
        });

        req.on('error', reject);
        req.on('timeout', () => {
            req.destroy();
            reject(new Error('Kết nối Proxy quá thời gian chờ (Timeout)'));
        });
    });
}

/**
 * Kiểm tra kết nối Proxy và lấy IP hiện tại
 */
export function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

export async function checkProxy(proxyConfig) {
    if (!proxyConfig || !proxyConfig.url) {
        return { live: false, message: 'Chưa cấu hình Proxy (URL trống)' };
    }

    const agent = getProxyAgent(proxyConfig);
    const startTime = Date.now();

    for (let attempt = 1; attempt <= 3; attempt++) {
        try {
            const data = await httpGetJson('https://api.ipify.org/?format=json', agent, 10000);
            if (data && data.ip) {
                const latency = Date.now() - startTime;
                return {
                    live: true,
                    ip: data.ip,
                    latencyMs: latency,
                    message: `Proxy hoạt động tốt! IP: ${data.ip} (${latency}ms)`
                };
            }
        } catch (err) {
            if (attempt < 3) {
                await sleep(2000);
            } else {
                return {
                    live: false,
                    error: err.message,
                    message: `Không thể kết nối qua Proxy: ${err.message}`
                };
            }
        }
    }

    return { live: false, message: 'Lỗi Proxy không phản hồi sau 3 lần thử.' };
}

/**
 * Đọc lịch sử các IP đã từng sử dụng để tránh trùng
 */
export async function getIpHistory() {
    try {
        const content = await fs.readFile(IP_HISTORY_FILE, 'utf8');
        return content.split('\n').map(line => line.trim()).filter(Boolean);
    } catch {
        return [];
    }
}

/**
 * Lưu IP mới vào lịch sử
 */
export async function saveIpToHistory(ip) {
    if (!ip) return;
    try {
        await fs.mkdir(path.dirname(IP_HISTORY_FILE), { recursive: true });
        await fs.appendFile(IP_HISTORY_FILE, `${ip}\n`, 'utf8');
    } catch {}
}

/**
 * Thực hiện Xoay IP (Hỗ trợ ProxyNo1 và mọi API xoay IP chuẩn)
 */
export async function rotateProxyIp(proxyConfig) {
    if (!proxyConfig || !proxyConfig.api_key) {
        return { success: false, message: 'Thiếu API Key để xoay IP!' };
    }

    const rawUrl = proxyConfig.change_ip_url || 'https://app.proxyno1.com/api/change-key-ip/{api_key}';
    const changeUrl = rawUrl.replace('{api_key}', encodeURIComponent(proxyConfig.api_key.trim()));

    try {
        console.log(`[🌐 Proxy] Đang gửi yêu cầu đổi IP tới: ${changeUrl}`);
        const data = await httpGetJson(changeUrl, null, 10000);

        // Xử lý phản hồi từ ProxyNo1 (status === 0: thành công) hoặc các API khác
        const isSuccess = data.status === 0 || data.code === 0 || data.success === true || data.status === 'success';

        if (isSuccess) {
            console.log('[🌐 Proxy] Đổi IP thành công! Đang chờ 7 giây để hệ thống kích hoạt...');
            await sleep(7000);

            // Kiểm tra IP mới qua Proxy
            const check = await checkProxy(proxyConfig);
            if (check.live) {
                const history = await getIpHistory();
                const isDuplicate = history.includes(check.ip);

                await saveIpToHistory(check.ip);

                return {
                    success: true,
                    ip: check.ip,
                    latencyMs: check.latencyMs,
                    isDuplicate,
                    message: `Đổi IP thành công! IP mới: ${check.ip} (${check.latencyMs}ms)${isDuplicate ? ' (Lưu ý: IP này đã từng dùng)' : ''}`
                };
            } else {
                return {
                    success: true,
                    message: 'API báo đổi IP thành công nhưng proxy chưa sẵn sàng ngay. Vui lòng thử lại sau vài giây.'
                };
            }
        } else {
            const msg = data.message || data.msg || JSON.stringify(data);
            return {
                success: false,
                message: `Chưa thể đổi IP: ${msg}`
            };
        }
    } catch (err) {
        return {
            success: false,
            message: `Lỗi khi gọi API xoay IP: ${err.message}`
        };
    }
}

/**
 * Kiểm tra IP Live thực tế của hệ thống (hỗ trợ cả Trực tiếp hoặc qua Proxy)
 */
export async function checkLiveConnection(proxyConfig = null) {
    const isProxyEnabled = proxyConfig && proxyConfig.enabled === true && Boolean(proxyConfig.url);
    const agent = isProxyEnabled ? getProxyAgent(proxyConfig) : null;
    const startTime = Date.now();

    try {
        const data = await httpGetJson('https://api.ipify.org/?format=json', agent, 10000);

        if (data && data.ip) {
            const latency = Date.now() - startTime;
            return {
                success: true,
                mode: isProxyEnabled ? 'proxy' : 'direct',
                ip: data.ip,
                latencyMs: latency,
                message: isProxyEnabled 
                    ? `🛡️ Đang chạy qua Proxy: ${data.ip} (${latency}ms)`
                    : `🌐 Đang kết nối Trực tiếp (Direct): ${data.ip} (${latency}ms)`
            };
        }
    } catch (err) {
        return {
            success: false,
            mode: isProxyEnabled ? 'proxy' : 'direct',
            error: err.message,
            message: isProxyEnabled
                ? `❌ Lỗi kết nối qua Proxy: ${err.message}`
                : `❌ Lỗi kiểm tra IP trực tiếp: ${err.message}`
        };
    }

    return {
        success: false,
        mode: isProxyEnabled ? 'proxy' : 'direct',
        message: 'Không nhận được phản hồi kiểm tra IP.'
    };
}


