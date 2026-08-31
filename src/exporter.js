import fs from 'node:fs/promises';
import path from 'node:path';

/**
 * Loại bỏ bài viết trùng lặp dựa trên ID, Code hoặc URL chuẩn hóa
 * @param {Array<Object>} items
 * @returns {Array<Object>}
 */
export function deduplicatePosts(items) {
    if (!Array.isArray(items)) return [];
    const seen = new Set();
    const cleanList = [];

    for (const item of items) {
        if (!item) continue;
        const idKey = String(item.id || item.code || item.pk || '').trim();
        const urlKey = String(item.url || '').trim().toLowerCase();

        const uniqueKey = idKey ? `id:${idKey}` : (urlKey ? `url:${urlKey}` : null);
        if (!uniqueKey) continue;

        if (!seen.has(uniqueKey)) {
            seen.add(uniqueKey);
            cleanList.push(item);
        }
    }
    return cleanList;
}

/**
 * Làm sạch các ký tự ngắt dòng dị biệt (Unicode Line Separator \u2028, \u2029) và ký tự điều khiển ẩn
 * giúp file JSON chuẩn 100%, không bị IDE/VS Code báo lỗi 'unusual line terminators'.
 */
export function sanitizeData(data) {
    if (typeof data === 'string') {
        return data
            .replace(/\u2028/g, '\n')
            .replace(/\u2029/g, '\n\n')
            .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '');
    }
    if (Array.isArray(data)) {
        return data.map(sanitizeData);
    }
    if (data !== null && typeof data === 'object') {
        const cleaned = {};
        for (const [key, value] of Object.entries(data)) {
            cleaned[key] = sanitizeData(value);
        }
        return cleaned;
    }
    return data;
}

/**
 * Xuất dữ liệu ra file JSON và CSV (Tự động lọc sạch trùng lặp & chuẩn hóa ngắt dòng)
 * @param {Array<Object>} items - Danh sách các bài viết / profile
 * @param {Object} [options]
 * @param {string} [options.outputDir='output']
 * @param {string} [options.filename='threads_results']
 */
export async function exportData(items, { outputDir = 'output', filename = 'threads_results' } = {}) {
    const cleanItems = sanitizeData(deduplicatePosts(items));
    if (!cleanItems || cleanItems.length === 0) {
        console.log('[!] Không có dữ liệu để xuất.');
        return;
    }


    const dirPath = path.resolve(outputDir);
    await fs.mkdir(dirPath, { recursive: true });

    // 1. Xuất file JSON
    const jsonPath = path.join(dirPath, `${filename}.json`);
    await fs.writeFile(jsonPath, JSON.stringify(cleanItems, null, 2), 'utf8');
    console.log(`\x1b[32m[✔] Đã lưu file JSON:\x1b[0m ${jsonPath} (${cleanItems.length} bản ghi sạch)`);

    // 2. Xuất file CSV (kèm UTF-8 BOM để mở tiếng Việt trên Excel không bị lỗi font)
    const csvPath = path.join(dirPath, `${filename}.csv`);
    const csvContent = convertToCSV(cleanItems);
    await fs.writeFile(csvPath, '\uFEFF' + csvContent, 'utf8');
    console.log(`\x1b[32m[✔] Đã lưu file CSV :\x1b[0m ${csvPath}`);
}


/**
 * Chuyển đổi mảng đối tượng thành chuỗi CSV
 */
function convertToCSV(items) {
    if (!items.length) return '';

    // Gom tất cả các key độc nhất làm cột
    const headerKeys = [
        'id',
        'keyword',
        'author_username',
        'author_name',
        'author_is_verified',
        'text',
        'published_at',
        'likes_count',
        'replies_count',
        'reposts_count',
        'views_count',
        'url',
        'media_urls',
        'scraped_at'
    ];

    const rows = [];
    rows.push(headerKeys.join(','));

    for (const item of items) {
        const row = headerKeys.map(key => {
            let val = '';
            if (key === 'author_username') val = item.author?.username || '';
            else if (key === 'author_name') val = item.author?.name || '';
            else if (key === 'author_is_verified') val = item.author?.isVerified ? 'true' : 'false';
            else if (key === 'likes_count') val = item.stats?.likes ?? '';
            else if (key === 'replies_count') val = item.stats?.replies ?? '';
            else if (key === 'reposts_count') val = item.stats?.reposts ?? '';
            else if (key === 'views_count') val = item.stats?.views ?? '';
            else if (key === 'published_at') val = item.publishedAt || '';
            else if (key === 'media_urls') val = Array.isArray(item.media) ? item.media.join(' | ') : '';
            else if (key === 'scraped_at') val = item.scrapedAt || '';
            else val = item[key] !== undefined && item[key] !== null ? item[key] : '';

            // Escape dấu nháy kép và xuống dòng trong CSV
            const strVal = String(val).replace(/"/g, '""');
            return `"${strVal}"`;
        });
        rows.push(row.join(','));
    }

    return rows.join('\r\n');
}
