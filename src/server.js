import express from 'express';
import http from 'node:http';
import { WebSocketServer, WebSocket } from 'ws';
import path from 'node:path';
import fs from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { runThreadsScraper } from './threads-scraper.js';
import { exportData, deduplicatePosts } from './exporter.js';
import { KEYWORD_CATEGORIES, ALL_PRESET_KEYWORDS } from './keyword-presets.js';
import { isGoldPost, filterGoldDataset, DEFAULT_GOLD_CRITERIA } from './gold-filter.js';
import { checkProxy, rotateProxyIp, checkLiveConnection, loadProxyConfigFromFile, DEFAULT_PROXY_CONFIG } from './proxy-manager.js';


const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const rootDir = path.resolve(__dirname, '..');

const app = express();
const server = http.createServer(app);
const wss = new WebSocketServer({ server, path: '/ws' });
const PORT = process.env.PORT || 3300;

app.use(express.json());

// Trạng thái Scraper & Kết quả toàn cục
let isScraping = false;
let currentGoldResults = [];

let scraperProcess = null;
let logSubscribers = [];
const wsClients = new Set();

wss.on('connection', (ws) => {
    wsClients.add(ws);
    // Gửi trạng thái ban đầu
    ws.send(JSON.stringify({ type: 'status', isScraping, time: new Date().toLocaleTimeString('vi-VN') }));
    ws.on('close', () => wsClients.delete(ws));
    ws.on('error', () => wsClients.delete(ws));
});

function stripAnsi(str) {
    if (typeof str !== 'string') return String(str || '');
    return str.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '');
}

function broadcastEvent(payload) {
    const rawData = { ...payload, time: new Date().toLocaleTimeString('vi-VN') };
    const dataString = JSON.stringify(rawData);

    // 1. Gửi tức thì qua WebSocket (0ms latency, không buffer)
    for (const client of wsClients) {
        if (client.readyState === WebSocket.OPEN) {
            try {
                client.send(dataString);
            } catch {}
        }
    }

    // 2. Gửi qua SSE (Dự phòng cho trình duyệt cũ)
    logSubscribers.forEach(res => {
        try {
            res.write(`data: ${dataString}\n\n`);
        } catch {}
    });
}

function broadcastLog(message, type = 'info') {
    const cleanMessage = stripAnsi(message);
    broadcastEvent({ message: cleanMessage, type });
}




// 1. SSE Logs Endpoint
app.get('/api/logs', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders();

    logSubscribers.push(res);
    req.on('close', () => {
        logSubscribers = logSubscribers.filter(r => r !== res);
    });
});

// 2. Lấy cấu hình (Tự động nạp proxy từ file duy nhất proxy.json)
app.get('/api/config', async (req, res) => {
    try {
        const configRaw = await fs.readFile(path.join(rootDir, 'config.json'), 'utf8').catch(() => '{}');
        const config = JSON.parse(configRaw);

        // Nạp proxy_config trực tiếp từ file duy nhất proxy.json
        let proxyConfig = DEFAULT_PROXY_CONFIG;
        try {
            const proxyRaw = await fs.readFile(path.join(rootDir, 'proxy.json'), 'utf8');
            proxyConfig = JSON.parse(proxyRaw);
        } catch {}

        config.proxy_config = proxyConfig;
        res.json({ success: true, config });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 3. Lưu cấu hình (Tách bạch: config.json lưu cấu hình chung, proxy.json lưu proxy)
app.post('/api/config', async (req, res) => {
    try {
        const newConfig = { ...req.body };
        const proxyConfig = newConfig.proxy_config;
        delete newConfig.proxy_config;

        // 1. Lưu cấu hình chung vào config.json
        await fs.writeFile(path.join(rootDir, 'config.json'), JSON.stringify(newConfig, null, 2), 'utf8');

        // 2. Lưu cấu hình proxy vào file duy nhất proxy.json
        if (proxyConfig) {
            await fs.writeFile(path.join(rootDir, 'proxy.json'), JSON.stringify(proxyConfig, null, 2), 'utf8');
        }

        res.json({ success: true, message: 'Đã lưu cấu hình thành công!' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});


// 3.1. Lấy danh sách 100+ từ khóa mẫu theo chủ đề
app.get('/api/keywords/presets', (req, res) => {
    res.json({
        success: true,
        categories: KEYWORD_CATEGORIES,
        allKeywords: ALL_PRESET_KEYWORDS,
        total: ALL_PRESET_KEYWORDS.length
    });
});


// 4. Lấy dữ liệu kết quả cào
app.get('/api/results', async (req, res) => {
    try {
        const resultsPath = path.join(rootDir, 'output', 'threads_results.json');
        const data = await fs.readFile(resultsPath, 'utf8');
        res.json({ success: true, results: JSON.parse(data) });
    } catch {
        res.json({ success: true, results: [] });
    }
});

// 5. Xóa toàn bộ kết quả
app.delete('/api/results', async (req, res) => {
    try {
        const jsonPath = path.join(rootDir, 'output', 'threads_results.json');
        const csvPath = path.join(rootDir, 'output', 'threads_results.csv');
        await fs.unlink(jsonPath).catch(() => {});
        await fs.unlink(csvPath).catch(() => {});
        await fs.writeFile(jsonPath, '[]', 'utf8').catch(() => {});
        res.json({ success: true, message: 'Đã xóa toàn bộ dữ liệu kết quả.' });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 5.1. Xóa các bài viết đã chọn (Batch Delete)
app.post('/api/results/delete-batch', async (req, res) => {
    try {
        const { ids = [] } = req.body;
        if (!ids || ids.length === 0) {
            return res.status(400).json({ success: false, message: 'Chưa có bài viết nào được chọn.' });
        }

        const jsonPath = path.join(rootDir, 'output', 'threads_results.json');
        let currentItems = [];
        try {
            const raw = await fs.readFile(jsonPath, 'utf8');
            currentItems = JSON.parse(raw);
        } catch {
            currentItems = [];
        }

        const idsSet = new Set(ids.map(String));
        const updatedItems = currentItems.filter(p => !idsSet.has(String(p.id)));

        await exportData(updatedItems, { outputDir: path.join(rootDir, 'output'), filename: 'threads_results' });
        res.json({ success: true, count: ids.length, remaining: updatedItems.length, message: `Đã xóa ${ids.length} bài viết đã chọn.` });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 5.2. Lọc bỏ toàn bộ bài viết trùng lặp (Deduplicate database)
app.post('/api/results/deduplicate', async (req, res) => {
    try {
        const jsonPath = path.join(rootDir, 'output', 'threads_results.json');
        let currentItems = [];
        try {
            const raw = await fs.readFile(jsonPath, 'utf8');
            currentItems = JSON.parse(raw);
        } catch {
            currentItems = [];
        }

        const initialCount = currentItems.length;
        const cleanItems = deduplicatePosts(currentItems);
        const removedCount = initialCount - cleanItems.length;

        await exportData(cleanItems, { outputDir: path.join(rootDir, 'output'), filename: 'threads_results' });
        broadcastLog(`🧹 Đã lọc sạch dữ liệu: Loại bỏ ${removedCount} bài trùng lặp, còn lại ${cleanItems.length} bài.`, 'success');
        res.json({ success: true, removedCount, remainingCount: cleanItems.length, results: cleanItems });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 5.3. Lấy dữ liệu Data Gold
app.get('/api/results/gold', async (req, res) => {
    try {
        const goldPath = path.join(rootDir, 'output', 'threads_gold.json');
        const data = await fs.readFile(goldPath, 'utf8');
        res.json({ success: true, results: JSON.parse(data) });
    } catch {
        res.json({ success: true, results: [] });
    }
});

// 5.4. Quét & Tái lọc toàn bộ Data Gold (Re-evaluate Gold Dataset)
app.post('/api/results/gold/re-evaluate', async (req, res) => {
    try {
        const rawPath = path.join(rootDir, 'output', 'threads_results.json');
        let rawItems = [];
        try {
            const raw = await fs.readFile(rawPath, 'utf8');
            rawItems = JSON.parse(raw);
        } catch {
            rawItems = [];
        }

        const criteria = req.body.criteria || DEFAULT_GOLD_CRITERIA;
        const goldItems = filterGoldDataset(rawItems, criteria);
        currentGoldResults = goldItems;

        await exportData(goldItems, { outputDir: path.join(rootDir, 'output'), filename: 'threads_gold' });
        broadcastLog(`💎 Đã quét lọc Data Gold: Thu được ${goldItems.length} bài viết chất lượng cao từ ${rawItems.length} bài thô!`, 'success');
        res.json({
            success: true,
            totalRaw: rawItems.length,
            goldCount: goldItems.length,
            results: goldItems
        });
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 6. Tải file CSV Dữ liệu Thô
app.get('/api/export/csv', (req, res) => {
    const csvPath = path.join(rootDir, 'output', 'threads_results.csv');
    res.download(csvPath, 'threads_results.csv', err => {
        if (err && !res.headersSent) res.status(404).send('Chưa có file CSV để tải.');
    });
});

// 7. Tải file JSON Dữ liệu Thô
app.get('/api/export/json', (req, res) => {
    const jsonPath = path.join(rootDir, 'output', 'threads_results.json');
    res.download(jsonPath, 'threads_results.json', err => {
        if (err && !res.headersSent) res.status(404).send('Chưa có file JSON để tải.');
    });
});

// 7.1. Tải file CSV Data Gold
app.get('/api/export/gold/csv', (req, res) => {
    const csvPath = path.join(rootDir, 'output', 'threads_gold.csv');
    res.download(csvPath, 'threads_gold.csv', err => {
        if (err && !res.headersSent) res.status(404).send('Chưa có file CSV Data Gold để tải.');
    });
});

// 7.2. Tải file JSON Data Gold
app.get('/api/export/gold/json', (req, res) => {
    const jsonPath = path.join(rootDir, 'output', 'threads_gold.json');
    res.download(jsonPath, 'threads_gold.json', err => {
        if (err && !res.headersSent) res.status(404).send('Chưa có file JSON Data Gold để tải.');
    });
});


// 7.1. Kiểm tra trạng thái Proxy
app.post('/api/proxy/check', async (req, res) => {
    let proxyConfig = req.body?.proxy_config;
    if (!proxyConfig || !proxyConfig.url) {
        proxyConfig = await loadProxyConfigFromFile();
    }
    try {
        const result = await checkProxy(proxyConfig);
        res.json(result);
    } catch (err) {
        res.status(500).json({ live: false, message: err.message });
    }
});

// 7.2. Xoay IP Proxy (ProxyNo1 & API Xoay IP)
app.post('/api/proxy/rotate', async (req, res) => {
    let proxyConfig = req.body?.proxy_config;
    if (!proxyConfig || !proxyConfig.api_key) {
        proxyConfig = await loadProxyConfigFromFile();
    }
    try {
        const result = await rotateProxyIp(proxyConfig);
        res.json(result);
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});

// 7.3. Kiểm tra IP Live hệ thống (Trực tiếp hoặc Proxy)
app.post('/api/network/live-ip', async (req, res) => {
    let proxyConfig = req.body?.proxy_config;
    if (!proxyConfig || (!proxyConfig.url && proxyConfig.enabled !== false)) {
        proxyConfig = await loadProxyConfigFromFile();
    }
    try {
        const result = await checkLiveConnection(proxyConfig);
        res.json(result);
    } catch (err) {
        res.status(500).json({ success: false, message: err.message });
    }
});


let currentAbortController = null;

// 8. Trạng thái Scraper
app.get('/api/status', (req, res) => {
    res.json({ isScraping });
});

// 9. Dừng cào dữ liệu
app.post('/api/scrape/stop', (req, res) => {
    if (!isScraping) {
        return res.json({ success: false, message: 'Hiện không có tiến trình cào nào đang chạy.' });
    }

    broadcastLog('Đang gửi lệnh dừng/tạm dừng cào Threads...', 'warning');
    if (currentAbortController) {
        currentAbortController.abort();
    }
    res.json({ success: true, message: 'Đã gửi lệnh dừng tiến trình cào!' });
});

// 10. Bắt đầu cào dữ liệu
app.post('/api/scrape/start', async (req, res) => {
    if (isScraping) {
        return res.status(400).json({ success: false, message: 'Scraper đang chạy, vui lòng đợi!' });
    }

    const config = req.body || {};
    isScraping = true;
    currentAbortController = new AbortController();
    res.json({ success: true, message: 'Đã khởi động tiến trình cào Threads!' });

    // Chạy bất đồng bộ
    (async () => {
        const modeDesc = config.mode === 'feed' ? 'Bảng tin Mới nhất' : `${(config.keywords || []).length} từ khóa tìm kiếm`;
        broadcastLog(`Khởi chạy Threads Scraper Pro với ${modeDesc}...`, 'start');
        const startTime = Date.now();

        // Đọc dữ liệu hiện có trong threads_results.json và threads_gold.json
        const resultsPath = path.join(rootDir, 'output', 'threads_results.json');
        const goldPath = path.join(rootDir, 'output', 'threads_gold.json');
        let currentResults = [];
        try {
            const raw = await fs.readFile(resultsPath, 'utf8');
            currentResults = JSON.parse(raw);
            if (!Array.isArray(currentResults)) currentResults = [];
        } catch {
            currentResults = [];
        }

        try {
            const rawGold = await fs.readFile(goldPath, 'utf8');
            currentGoldResults = JSON.parse(rawGold);
            if (!Array.isArray(currentGoldResults)) currentGoldResults = [];
        } catch {
            currentGoldResults = [];
        }

        try {
            // Intercept console.log để gửi ra SSE UI
            const originalLog = console.log;
            console.log = (...args) => {
                const msg = args.join(' ');
                broadcastLog(msg, 'info');
                originalLog.apply(console, args);
            };

            // Hàm lưu Realtime: Cào được bài nào phát ngay bài đó và lưu bất đồng bộ (Lọc trùng lặp & Data Gold)
            let saveTimeout = null;
            let saveGoldTimeout = null;
            const goldCriteria = config.gold_criteria || DEFAULT_GOLD_CRITERIA;

            const onItemCollected = (post) => {
                const postId = String(post.id || post.code || '').trim();
                const postUrl = String(post.url || '').trim().toLowerCase();
                const exists = currentResults.some(r => {
                    const rId = String(r.id || r.code || '').trim();
                    const rUrl = String(r.url || '').trim().toLowerCase();
                    return (postId && rId && postId === rId) || (postUrl && rUrl && postUrl === rUrl);
                });

                if (!exists) {
                    currentResults.unshift(post);
                    const isGold = isGoldPost(post, goldCriteria);

                    if (isGold) {
                        currentGoldResults.unshift(post);
                    }

                    // 1. Phát trực tiếp qua WebSocket/SSE NGAY LẬP TỨC (0ms)
                    broadcastEvent({
                        type: 'post',
                        post: post,
                        isGold: isGold,
                        message: `${isGold ? '💎 [GOLD] ' : '[+] '}Thu thập bài từ @${post.author?.username || 'user'}: "${(post.text || '').slice(0, 45)}..."`
                    });

                    // 2. Lưu ra file JSON & CSV bất đồng bộ (Debounce 300ms chống nghẽn đĩa)
                    if (saveTimeout) clearTimeout(saveTimeout);
                    saveTimeout = setTimeout(async () => {
                        try {
                            await exportData(currentResults, { outputDir: path.join(rootDir, 'output'), filename: 'threads_results' });
                        } catch {}
                    }, 300);

                    // 3. Nếu là Data Gold -> Lưu file Gold riêng biệt
                    if (isGold) {
                        if (saveGoldTimeout) clearTimeout(saveGoldTimeout);
                        saveGoldTimeout = setTimeout(async () => {
                            try {
                                await exportData(currentGoldResults, { outputDir: path.join(rootDir, 'output'), filename: 'threads_gold' });
                            } catch {}
                        }, 300);
                    }
                }
            };

            const results = await runThreadsScraper(config, {
                onItemCollected,
                abortSignal: currentAbortController.signal
            });

            if (saveTimeout) clearTimeout(saveTimeout);
            if (saveGoldTimeout) clearTimeout(saveGoldTimeout);
            try {
                await exportData(currentResults, { outputDir: path.join(rootDir, 'output'), filename: 'threads_results' });
                await exportData(currentGoldResults, { outputDir: path.join(rootDir, 'output'), filename: 'threads_gold' });
            } catch {}


            console.log = originalLog;

            const duration = ((Date.now() - startTime) / 1000).toFixed(1);
            if (currentAbortController.signal.aborted) {
                broadcastLog(`Đã dừng cào theo yêu cầu! Thu được ${results.length} bài viết trong ${duration}s.`, 'warning');
            } else {
                broadcastLog(`Hoàn thành cào Threads! Đã thu thập ${results.length} bài viết trong ${duration}s.`, 'success');
            }
        } catch (err) {
            broadcastLog(`Lỗi trong tiến trình cào: ${err.message}`, 'error');
        } finally {
            isScraping = false;
            currentAbortController = null;
            broadcastLog(`Tiến trình cào đã kết thúc.`, 'end');
        }
    })();
});

app.use(express.static(path.join(rootDir, 'public')));

server.listen(PORT, () => {
    console.log(`\n====================================================`);
    console.log(`  🌐 THREADS SCRAPER DASHBOARD UI ĐÃ SẴN SÀNG!     `);
    console.log(`  ⚡ WEBSOCKET + DIRECT GRAPHQL STREAM ACTIVE!      `);
    console.log(`  🔗 Mở trình duyệt tại: http://localhost:${PORT}   `);
    console.log(`====================================================\n`);
});


