import fs from 'node:fs/promises';
import path from 'node:path';
import { runThreadsScraper } from './threads-scraper.js';
import { exportData } from './exporter.js';

async function loadConfig() {
    const configPath = path.resolve('config.json');
    try {
        const file = await fs.readFile(configPath, 'utf8');
        return JSON.parse(file);
    } catch {
        return {
            keywords: ['thời sự', 'việt nam'],
            max_posts: 20,
            search_filter: 'top',
            start_date: null,
            end_date: null,
            concurrency: 3,
            headless: true
        };
    }
}


function parseCliArgs(defaultConfig) {
    const config = { ...defaultConfig };
    const args = process.argv.slice(2);

    for (const arg of args) {
        if (arg.startsWith('--mode=')) config.mode = arg.split('=')[1];
        if (arg.startsWith('--keyword=')) config.keywords = [arg.split('=')[1]];
        if (arg.startsWith('--max=')) config.max_posts = parseInt(arg.split('=')[1], 10);
        if (arg.startsWith('--filter=')) config.search_filter = arg.split('=')[1];
        if (arg.startsWith('--concurrency=')) config.concurrency = parseInt(arg.split('=')[1], 10);
        if (arg.startsWith('--start-date=')) config.start_date = arg.split('=')[1];
        if (arg.startsWith('--end-date=')) config.end_date = arg.split('=')[1];
        if (arg === '--headed') config.headless = false;
    }

    return config;
}


async function main() {
    const baseConfig = await loadConfig();
    const config = parseCliArgs(baseConfig);

    const startTime = Date.now();
    const results = await runThreadsScraper(config);
    const duration = ((Date.now() - startTime) / 1000).toFixed(1);

    console.log('\n====================================================');
    console.log(`[✔] HOÀN TẤT CÀO DỮ LIỆU THREADS TRONG ${duration}s!`);
    console.log(`    - Tổng số bài viết thu thập: \x1b[32m${results.length}\x1b[0m`);
    console.log('====================================================');

    if (results.length > 0) {
        await exportData(results, { outputDir: 'output', filename: 'threads_results' });
        
        console.log('\n[*] Mẫu bài viết thu thập được:');
        results.slice(0, 3).forEach((p, idx) => {
            console.log(`\n--- [Bài viết #${idx + 1} | Từ khóa: ${p.keyword || 'Profile'}] ---`);
            console.log(`Tác giả  : @${p.author?.username} ${p.author?.isVerified ? '✔ (Verified)' : ''}`);
            console.log(`Thời gian: ${p.publishedAt || 'N/A'}`);
            console.log(`Nội dung : ${p.text?.slice(0, 120)}...`);
            console.log(`Tương tác: ❤ ${p.stats?.likes} | 💬 ${p.stats?.replies} | 🔁 ${p.stats?.reposts}`);
            console.log(`Link     : ${p.url}`);
        });
    } else {
        console.log('[!] Không tìm thấy bài viết nào phù hợp với bộ lọc.');
    }
}

main();
