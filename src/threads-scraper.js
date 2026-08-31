import { chromium } from 'playwright';
import { parseGraphQLData, setupGraphQLInterceptor } from './graphql-client.js';
import { getPlaywrightProxy, loadProxyConfigFromFile } from './proxy-manager.js';




/**
 * Phân tích chuỗi ngày tháng thành đối tượng Date (Hỗ trợ ISO, DD/MM/YY, và thời gian tương đối như 2h, 3d, 1w)
 */
export function parseFlexibleDate(dateStr) {
    if (!dateStr) return null;
    dateStr = dateStr.trim();

    // 1. Dạng chuẩn ISO
    const isoDate = new Date(dateStr);
    if (!isNaN(isoDate.getTime()) && dateStr.includes('-') && dateStr.length >= 10) {
        return isoDate;
    }

    // 2. Dạng ngày tháng MM/DD/YY hoặc DD/MM/YYYY
    if (dateStr.includes('/')) {
        const parts = dateStr.split('/').map(p => parseInt(p, 10));
        if (parts.length === 3) {
            let [p1, p2, p3] = parts;
            let year = p3 < 100 ? 2000 + p3 : p3;
            let month = p1 > 12 ? p2 - 1 : p1 - 1;
            let day = p1 > 12 ? p1 : p2;
            const d = new Date(year, month, day);
            if (!isNaN(d.getTime())) return d;
        }
    }

    // 3. Dạng tương đối
    const now = new Date();
    const matchMin = dateStr.match(/(\d+)\s*(?:m|phút|min)/i);
    if (matchMin) return new Date(now.getTime() - parseInt(matchMin[1], 10) * 60 * 1000);

    const matchHour = dateStr.match(/(\d+)\s*(?:h|giờ|hour)/i);
    if (matchHour) return new Date(now.getTime() - parseInt(matchHour[1], 10) * 3600 * 1000);

    const matchDay = dateStr.match(/(\d+)\s*(?:d|ngày|day)/i);
    if (matchDay) return new Date(now.getTime() - parseInt(matchDay[1], 10) * 86400 * 1000);

    const matchWeek = dateStr.match(/(\d+)\s*(?:w|tuần|week)/i);
    if (matchWeek) return new Date(now.getTime() - parseInt(matchWeek[1], 10) * 7 * 86400 * 1000);

    return null;
}

/**
 * Kiểm tra khoảng ngày
 */
export function isWithinDateRange(publishedAtStr, startDateStr, endDateStr) {
    if (!startDateStr && !endDateStr) return true;
    if (!publishedAtStr) return true; // Không lọc bỏ nếu không xác định được ngày
    const postDate = parseFlexibleDate(publishedAtStr);
    if (!postDate) return true;

    if (startDateStr) {
        const start = new Date(startDateStr);
        start.setHours(0, 0, 0, 0);
        if (postDate < start) return false;
    }

    if (endDateStr) {
        const end = new Date(endDateStr);
        end.setHours(23, 59, 59, 999);
        if (postDate > end) return false;
    }

    return true;
}

/**
 * Nhận diện bài viết Tiếng Việt (Lọc bỏ triệt để các bài tiếng Anh, Trung, Nhật, Hàn, Thái, Nga...)
 */
export function isVietnameseText(text) {
    if (!text || typeof text !== 'string') return false;
    const clean = text.trim();
    if (clean.length < 2) return false;

    // 1. Kiểm tra ký tự tượng hình nước ngoài (Trung, Nhật, Hàn, Thái, Ả Rập, Nga)
    const foreignCharRegex = /[\u4e00-\u9fa5\u3040-\u30ff\uac00-\ud7af\u0e00-\u0e7f\u0600-\u06ff\u0400-\u04ff]/g;
    const foreignMatches = clean.match(foreignCharRegex) || [];
    if (foreignMatches.length >= 2) return false;

    // 2. Kiểm tra dấu tiếng Việt đặc trưng (Chuẩn 100% tiếng Việt có dấu)
    const vnRegex = /[àáạảãâầấậẩẫăằắặẳẵèéẹẻẽêềếệểễìíịỉĩòóọỏõôồốộổỗơờớợởỡùúụủũưừứựửữỳýỵỷỹđÀÁẠẢÃÂẦẤẬẨẪĂẰẮẶẲẴÈÉẸẺẼÊỀẾỆỂỄÌÍỊỈĨÒÓỌỎÕÔỒỐỘỔỖƠỜỚỢỞỠÙÚỤỦŨƯỪỨỰỬỮỲÝỴỶỸĐ]/i;
    if (vnRegex.test(clean)) return true;

    // 3. Tách từ để phân tích ngữ nghĩa
    const words = clean.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);
    if (words.length === 0) return false;

    // 4. Lọc bỏ các bài tiếng Anh (Khi chứa từ 5 từ tiếng Anh trở lên)
    const commonEnglishWords = new Set([
        'the', 'be', 'to', 'of', 'and', 'a', 'in', 'that', 'have', 'i', 'it', 'for', 'not', 'on', 'with', 'he',
        'as', 'you', 'do', 'at', 'this', 'but', 'his', 'by', 'from', 'they', 'we', 'say', 'her', 'she', 'or',
        'an', 'will', 'my', 'one', 'all', 'would', 'there', 'their', 'what', 'so', 'up', 'out', 'if', 'about',
        'who', 'get', 'which', 'go', 'me', 'when', 'make', 'can', 'like', 'time', 'no', 'just', 'him', 'know',
        'take', 'people', 'into', 'year', 'your', 'good', 'some', 'could', 'them', 'see', 'other', 'than', 'then',
        'now', 'look', 'only', 'come', 'its', 'over', 'think', 'also', 'back', 'after', 'use', 'two', 'how',
        'our', 'work', 'first', 'well', 'way', 'even', 'new', 'want', 'because', 'any', 'these', 'give', 'day',
        'most', 'us', 'is', 'are', 'was', 'were', 'been', 'has', 'had', 'am', 'very', 'here', 'why', 'where'
    ]);
    const englishWordCount = words.filter(w => commonEnglishWords.has(w)).length;
    // Nếu chứa từ 5 từ tiếng Anh trở lên -> Loại bỏ
    if (englishWordCount >= 5) {
        return false;
    }

    // 5. Kiểm tra từ tiếng Việt phổ biến không dấu

    const commonVn = new Set([
        'va', 'cua', 'la', 'co', 'duoc', 'trong', 'nguoi', 'cho', 'voi', 'nay', 'cac', 'khong', 'mot', 'da',
        'tai', 've', 'theo', 'nhung', 'nhieu', 'tu', 'nhu', 'de', 'khi', 'ra', 'vao', 'len', 'xuong', 'thi',
        'ma', 'o', 'day', 'do', 'ai', 'gi', 'sao', 'the', 'nao', 'viet', 'nam', 'ha', 'noi', 'sai', 'gon',
        'quan', 'huyen', 'phuong', 'xa', 'dong', 'ngay', 'thang', 'nam', 'tin', 'tuc', 'thoi', 'su',
        'minh', 'chua', 'phai', 'biet', 'dang', 'cung', 'truoc', 'sau', 'chuyen', 'thay', 'cuoc', 'song', 'cam', 'on'
    ]);
    const vnMatches = words.filter(w => commonVn.has(w)).length;
    if (vnMatches >= 2 && englishWordCount === 0) return true;

    return false;
}



/**
 * Hàm trích xuất toàn bộ bài viết từ DOM Threads (Hỗ trợ bóc tách đầy đủ văn bản, tương tác, view, media)
 */
async function extractPostsFromPage(page, keywordTag = '') {
    return await page.evaluate((tag) => {
        const results = [];
        const seenIds = new Set();
        
        // Tìm tất cả các link bài viết (/post/...)
        const postAnchors = document.querySelectorAll('a[href*="/post/"]');

        postAnchors.forEach(a => {
            try {
                const href = a.getAttribute('href') || '';
                const match = href.match(/\/post\/([a-zA-Z0-9_\-]+)/);
                if (!match) return;
                const postId = match[1];

                if (seenIds.has(postId)) return;
                seenIds.add(postId);

                // Leo lên container cha chứa toàn bộ bài viết (ARTICLE hoặc data-pressable-container)
                let container = a;
                let cur = a.parentElement;
                while (cur && cur !== document.body) {
                    if (
                        cur.tagName === 'ARTICLE' || 
                        cur.getAttribute('data-pressable-container') === 'true' ||
                        (cur.parentElement && (cur.parentElement.tagName === 'MAIN' || cur.parentElement.getAttribute('role') === 'main'))
                    ) {
                        container = cur;
                        break;
                    }
                    cur = cur.parentElement;
                }
                if (!container || container === a) {
                    let p = a.parentElement;
                    for (let i = 0; i < 6; i++) {
                        if (p && p.parentElement) p = p.parentElement;
                    }
                    container = p || a;
                }


                // 1. Tác giả (Author)
                let username = '';
                let profileUrl = '';
                const authorLink = container.querySelector('a[href*="/@"], a[role="link"][href*="/@"]');
                if (authorLink) {
                    const authorHref = authorLink.getAttribute('href') || '';
                    const uMatch = authorHref.match(/@([a-zA-Z0-9._]+)/);
                    if (uMatch) username = uMatch[1];
                }

                // Fallback lấy username từ URL bài viết /@username/post/ID
                if (!username) {
                    const postUrlMatch = href.match(/@([a-zA-Z0-9._]+)\/post/);
                    if (postUrlMatch) username = postUrlMatch[1];
                }

                if (!username) username = 'threads_user';
                profileUrl = `https://www.threads.net/@${username}`;


                const avatarImg = container.querySelector('img[alt*="avatar"], img[src*="cdninstagram.com"], img[src*="fbcdn.net"]');
                const avatar = avatarImg ? avatarImg.src : null;

                const verifiedIcon = container.querySelector('svg[aria-label*="Verified"], svg[title*="Verified"], svg[aria-label*="Đã xác minh"]');
                const isVerified = !!verifiedIcon;

                // 2. Thời gian đăng
                let publishedAt = '';
                const timeEl = container.querySelector('time');
                if (timeEl) {
                    publishedAt = timeEl.getAttribute('datetime') || timeEl.innerText.trim();
                }

                // 3. Nội dung văn bản (Text Content)
                const textLines = [];
                const rawText = container.innerText || '';
                const lines = rawText.split('\n').map(l => l.trim()).filter(Boolean);

                for (const line of lines) {
                    if (line === username || line === `@${username}`) continue;
                    if (line.match(/^\d+\s*(?:h|giờ|phút|m|min|ngày|d|day|tuần|w|week|tháng|năm|yr|views|lượt xem)$/i)) continue;
                    if (line.match(/^\d+[\/.-]\d+([\/.-]\d+)?$/)) continue;
                    if (
                        line === 'Thread' ||
                        line === 'Translate' ||
                        line === 'Dịch' ||
                        line === 'Theo dõi' ||
                        line === 'Follow' ||
                        line.includes('Log in') ||
                        line.includes('Threads Terms') ||
                        line.includes('Privacy Policy') ||
                        line.includes('Cookies Policy') ||
                        line.includes('See what people are talking') ||
                        line.includes('Report a problem') ||
                        line.includes('©')
                    ) continue;
                    if (line.match(/^[\d.,]+[kKmM]?$/)) continue;

                    if (!textLines.includes(line)) {
                        textLines.push(line);
                    }
                }

                const text = textLines.join('\n').trim();


                // 4. Media (Hình ảnh & Video)
                const media = [];
                container.querySelectorAll('img:not([alt*="avatar"])').forEach(img => {
                    if (img.src && !img.src.includes('avatar') && !img.src.includes('profile_pic') && !media.includes(img.src)) {
                        media.push(img.src);
                    }
                });
                container.querySelectorAll('video').forEach(v => {
                    if (v.src && !media.includes(v.src)) {
                        media.push(v.src);
                    }
                });

                // 5. Thống kê tương tác (Likes, Replies, Reposts, Views)
                const stats = { likes: 0, replies: 0, reposts: 0, views: null };
                const textAll = container.innerText;

                // Parse views
                const viewsMatch = textAll.match(/(\d+(?:[.,]\d+)?[kKmM]?)\s*(?:views|lượt xem)/i);
                if (viewsMatch) stats.views = parseNumber(viewsMatch[1]);

                // Parse likes, replies, reposts từ các nút hoặc text
                const buttons = container.querySelectorAll('button, div[role="button"], span');
                buttons.forEach(btn => {
                    const aria = (btn.getAttribute('aria-label') || '').toLowerCase();
                    const bText = btn.innerText.trim();

                    if (aria.includes('thích') || aria.includes('like')) {
                        const m = aria.match(/\d+/) || bText.match(/\d+/);
                        if (m) stats.likes = parseInt(m[0], 10);
                    } else if (aria.includes('bình luận') || aria.includes('trả lời') || aria.includes('reply')) {
                        const m = aria.match(/\d+/) || bText.match(/\d+/);
                        if (m) stats.replies = parseInt(m[0], 10);
                    } else if (aria.includes('đăng lại') || aria.includes('repost')) {
                        const m = aria.match(/\d+/) || bText.match(/\d+/);
                        if (m) stats.reposts = parseInt(m[0], 10);
                    }
                });

                // Fallback nếu không có aria-label: lấy các số ở cuối card
                if (stats.likes === 0 && stats.replies === 0) {
                    const numbers = textAll.match(/\b(\d+(?:[.,]\d+)?[kKmM]?)\b/g);
                    if (numbers && numbers.length >= 2) {
                        const validNums = numbers.map(parseNumber).filter(n => n > 0 && n < 10000000);
                        if (validNums.length >= 1 && stats.likes === 0) stats.likes = validNums[0];
                        if (validNums.length >= 2 && stats.replies === 0) stats.replies = validNums[1];
                        if (validNums.length >= 3 && stats.reposts === 0) stats.reposts = validNums[2];
                    }
                }

                function parseNumber(s) {
                    if (!s) return 0;
                    s = s.toString().toLowerCase().replace(',', '.');
                    if (s.endsWith('k')) return Math.round(parseFloat(s) * 1000);
                    if (s.endsWith('m')) return Math.round(parseFloat(s) * 1000000);
                    return parseInt(s, 10) || 0;
                }

                const postUrl = href.startsWith('http') ? href : `https://www.threads.net${href}`;

                results.push({
                    id: postId,
                    keyword: tag || undefined,
                    author: {
                        username,
                        profileUrl,
                        avatar,
                        isVerified
                    },
                    text,
                    publishedAt,
                    stats,
                    media,
                    url: postUrl,
                    scrapedAt: new Date().toISOString()
                });
            } catch {}
        });

        return results;
    }, keywordTag);
}

/**
 * Chặn các tài nguyên rác và tracker để tăng tốc tải trang
 */
async function setupPageOptimizations(page) {
    try {
        await page.route('**/*', (route) => {
            const url = route.request().url();
            if (
                url.includes('google-analytics') ||
                url.includes('googletagmanager') ||
                url.includes('clarity.ms') ||
                url.includes('hs-scripts') ||
                url.includes('intercom') ||
                url.includes('tiktok.com') ||
                url.includes('doubleclick.net')
            ) {
                return route.abort();
            }
            return route.continue();
        });
    } catch {}
}

/**
 * Hàm điều hướng trang web an toàn chống timeout và chống treo
 */
async function safeGoto(page, url, timeout = 30000) {
    try {
        await page.goto(url, { waitUntil: 'commit', timeout });
    } catch {
        try {
            await page.goto(url, { timeout: 15000 });
        } catch {}
    }
}




/**
 * 🌟 CHẾ ĐỘ 1: Cào Bảng tin Mới nhất trên toàn Threads (Feed Khám Phá)
 */
export async function scrapeLatestFeed(context, {
    maxPosts = 50,
    startDate = null,
    endDate = null,
    onlyVietnamese = true,
    onItemCollected = null,
    abortSignal = null
}) {
    const page = await context.newPage();
    await setupPageOptimizations(page);

    const onAbort = () => {
        try { page.close(); } catch {}
    };
    if (abortSignal) {
        abortSignal.addEventListener('abort', onAbort, { once: true });
    }

    const feedUrl = `https://www.threads.net/`;
    console.log(`[+] Đang mở Bảng tin Mới nhất: ${feedUrl} ...`);

    const collectedMap = new Map();
    let consecutiveNoNewPosts = 0;
    let scrollCount = 0;
    const maxScrollLimit = Math.max(100, maxPosts * 4);

    try {
        if (abortSignal?.aborted) return [];

        // 🛡️ TẦNG 2: Chặn và bắt trực tiếp dữ liệu gói tin GraphQL của Meta Threads
        setupGraphQLInterceptor(page, {
            keywordTag: 'Bảng tin Mới nhất',
            startDate,
            endDate,
            onlyVietnamese,
            collectedMap,
            onItemCollected,
            abortSignal,
            isWithinDateRangeFn: isWithinDateRange,
            isVietnameseTextFn: isVietnameseText
        });

        await safeGoto(page, feedUrl, 35000);
        await page.waitForFunction(() => document.querySelectorAll('a[href*="/post/"]').length > 0 || document.querySelectorAll('a').length > 5, { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(2000);

        while (collectedMap.size < maxPosts && scrollCount < maxScrollLimit) {
            if (abortSignal?.aborted) {
                console.log(`[!] Đã nhận tín hiệu tạm dừng/dừng cào Bảng tin.`);
                break;
            }

            scrollCount++;
            const beforeCount = collectedMap.size;

            const items = await extractPostsFromPage(page, `Bảng tin Mới nhất`);

            for (const item of items) {
                if (abortSignal?.aborted) break;
                if (!isWithinDateRange(item.publishedAt, startDate, endDate)) continue;
                if (onlyVietnamese && item.text && !isVietnameseText(item.text)) continue;

                if (!collectedMap.has(item.id)) {
                    collectedMap.set(item.id, item);
                    if (typeof onItemCollected === 'function') {
                        try { onItemCollected(item); } catch {}
                    }
                }
            }

            const afterCount = collectedMap.size;
            console.log(`[*] [Bảng tin] Đã thu thập: ${collectedMap.size}/${maxPosts} bài viết (Cuộn lần ${scrollCount}/${maxScrollLimit})...`);

            if (collectedMap.size >= maxPosts || abortSignal?.aborted) break;

            if (afterCount === beforeCount) {
                consecutiveNoNewPosts++;
                if (consecutiveNoNewPosts >= 10) {
                    console.log('[i] Đã cuộn đến cuối bảng tin hiện có.');
                    break;
                }
            } else {
                consecutiveNoNewPosts = 0;
            }

            // Cuộn trang mượt mà bằng Mouse Wheel + Scroll
            await page.mouse.wheel(0, 2200);
            await page.evaluate(() => window.scrollBy(0, 2200));
            await page.waitForTimeout(1400);
        }

    } catch (err) {
        if (!abortSignal?.aborted) {
            console.error(`[!] Lỗi cào bảng tin feed: ${err.message}`);
        }
    } finally {
        if (abortSignal && onAbort) {
            abortSignal.removeEventListener('abort', onAbort);
        }
        try { await page.close(); } catch {}
    }

    console.log(`[✔] Đã hoàn thành/dừng cào Bảng tin: Thu được ${collectedMap.size} bài viết.`);
    return Array.from(collectedMap.values()).slice(0, maxPosts);
}

/**
 * 🔎 CHẾ ĐỘ 2: Cào theo Từ khóa tìm kiếm (Worker đa luồng với cơ chế cuộn thông minh)
 */
export async function scrapeKeywordWorker(context, {
    keyword,
    maxPosts = 50,
    searchFilter = 'top',
    startDate = null,
    endDate = null,
    onlyVietnamese = true,
    onItemCollected = null,
    abortSignal = null
}) {
    const page = await context.newPage();
    await setupPageOptimizations(page);

    const onAbort = () => {
        try { page.close(); } catch {}
    };
    if (abortSignal) {
        abortSignal.addEventListener('abort', onAbort, { once: true });
    }

    const filterParam = searchFilter === 'recent' ? 'recent' : 'default';
    let searchUrl = `https://www.threads.net/search?q=${encodeURIComponent(keyword)}&serp_type=${filterParam}`;

    console.log(`[+] [Luồng bắt đầu] Từ khóa: "${keyword}" (Sắp xếp: ${searchFilter})`);

    const collectedMap = new Map();
    let scrollCount = 0;
    let consecutiveNoNewPosts = 0;
    let hasSwitchedToRecent = false;
    const maxScrollLimit = Math.max(100, maxPosts * 4);

    try {
        if (abortSignal?.aborted) return [];

        // 🛡️ TẦNG 2: Chặn và bắt trực tiếp dữ liệu gói tin GraphQL của Meta Threads
        setupGraphQLInterceptor(page, {
            keywordTag: keyword,
            startDate,
            endDate,
            onlyVietnamese,
            collectedMap,
            onItemCollected,
            abortSignal,
            isWithinDateRangeFn: isWithinDateRange,
            isVietnameseTextFn: isVietnameseText
        });

        await safeGoto(page, searchUrl, 30000);
        await page.waitForFunction(() => document.querySelectorAll('a[href*="/post/"]').length > 0 || document.querySelectorAll('a').length > 5, { timeout: 10000 }).catch(() => {});
        await page.waitForTimeout(1500);

        while (collectedMap.size < maxPosts && scrollCount < maxScrollLimit) {
            if (abortSignal?.aborted) {
                console.log(`[!] Đã nhận tín hiệu dừng cào từ khóa "${keyword}".`);
                break;
            }

            scrollCount++;
            const beforeCount = collectedMap.size;

            const rawPosts = await extractPostsFromPage(page, keyword);

            for (const post of rawPosts) {
                if (abortSignal?.aborted) break;
                if (!isWithinDateRange(post.publishedAt, startDate, endDate)) continue;
                if (onlyVietnamese && post.text && !isVietnameseText(post.text)) continue;

                if (!collectedMap.has(post.id)) {
                    collectedMap.set(post.id, post);
                    if (typeof onItemCollected === 'function') {
                        try { onItemCollected(post); } catch {}
                    }
                }
            }

            if (collectedMap.size >= maxPosts || abortSignal?.aborted) break;

            const afterCount = collectedMap.size;
            console.log(`[*] [Từ khóa "${keyword}"] Đã thu thập: ${collectedMap.size}/${maxPosts} bài viết (Cuộn lần ${scrollCount}/${maxScrollLimit})...`);

            if (afterCount === beforeCount) {
                consecutiveNoNewPosts++;
                // Nếu mục 'top' hết bài và chưa đủ số lượng, tự động chuyển sang mục 'recent' để vét tiếp
                if (consecutiveNoNewPosts >= 3 && !hasSwitchedToRecent && collectedMap.size < maxPosts) {
                    hasSwitchedToRecent = true;
                    console.log(`[i] [Từ khóa "${keyword}"] Đang chuyển sang tab Mới nhất (Recent) để thu thập thêm bài viết...`);
                    const recentUrl = `https://www.threads.net/search?q=${encodeURIComponent(keyword)}&serp_type=recent`;
                    await safeGoto(page, recentUrl, 25000);
                    await page.waitForTimeout(1500);
                    consecutiveNoNewPosts = 0;
                    continue;
                }
                if (consecutiveNoNewPosts >= 12) {
                    console.log(`[i] [Từ khóa "${keyword}"] Đã cuộn hết toàn bộ kết quả tìm kiếm trên Threads.`);
                    break;
                }
            } else {
                consecutiveNoNewPosts = 0;
            }

            // Cuộn trang kích hoạt Virtual DOM của Threads
            await page.mouse.wheel(0, 2200);
            await page.evaluate(() => window.scrollBy(0, 2200));
            await page.waitForTimeout(1200);
        }

    } catch (err) {
        if (!abortSignal?.aborted) {
            console.error(`[!] Lỗi cào từ khóa "${keyword}": ${err.message}`);
        }
    } finally {
        if (abortSignal && onAbort) {
            abortSignal.removeEventListener('abort', onAbort);
        }
        try { await page.close(); } catch {}
    }

    console.log(`[✔] [Luồng xong/dừng] Từ khóa: "${keyword}" -> Thu được ${collectedMap.size} bài viết.`);
    return Array.from(collectedMap.values()).slice(0, maxPosts);
}

/**
 * Quản lý hàng đợi Đa luồng
 */
async function runConcurrentPool(items, limit, workerFn, abortSignal = null) {
    const results = [];
    const executing = new Set();

    for (const item of items) {
        if (abortSignal?.aborted) break;
        const p = Promise.resolve().then(() => workerFn(item));
        results.push(p);
        executing.add(p);

        const clean = () => executing.delete(p);
        p.then(clean, clean);

        if (executing.size >= limit) {
            await Promise.race(executing);
        }
    }

    return (await Promise.all(results)).flat();
}

/**
 * Hàm điều phối chính (Main Scraper Runner)
 */
export async function runThreadsScraper(config = {}, { onItemCollected, abortSignal } = {}) {
    const {
        mode = 'feed',
        keywords = ['thời sự', 'việt nam'],
        max_posts = 20,
        search_filter = 'top',
        start_date = null,
        end_date = null,
        only_vietnamese = true,
        concurrency = 3,
        headless = true
    } = config;

    console.log('====================================================');
    console.log('    THREADS SCRAPER PRO (ĐA LUỒNG & BẢNG TIN MỚI)   ');
    console.log('====================================================');
    console.log(`Chế độ (Mode)       : \x1b[33m${mode === 'feed' ? '🌟 BẢNG TIN MỚI NHẤT (FEED KHÁM PHÁ)' : '🏷️ TÌM KIẾM THEO TỪ KHÓA'}\x1b[0m`);
    console.log(`Số bài tối đa (Max) : ${max_posts} bài / mục`);
    console.log(`Lọc Tiếng Việt      : ${only_vietnamese ? '🇻🇳 Bật (Chỉ lấy tiếng Việt)' : '🌐 Tắt (Lấy tất cả)'}`);
    if (mode === 'search') {
        console.log(`Số luồng song song  : ${concurrency} luồng cùng lúc`);
        console.log(`Bộ lọc sắp xếp      : ${search_filter}`);
    }
    if (start_date || end_date) {
        console.log(`Lọc khoảng ngày     : \x1b[35m${start_date || 'Bất kỳ'} -> ${end_date || 'Hiện tại'}\x1b[0m`);
    } else {
        console.log(`Lọc khoảng ngày     : Tất cả thời gian (Không giới hạn)`);
    }
    console.log('----------------------------------------------------\n');

    let proxyConfig = config.proxy_config;
    if (!proxyConfig || (!proxyConfig.url && proxyConfig.enabled !== false)) {
        proxyConfig = await loadProxyConfigFromFile();
    }
    const playwrightProxy = getPlaywrightProxy(proxyConfig);

    if (playwrightProxy) {
        console.log(`[🌐 Proxy] Đang chạy qua Proxy: \x1b[36m${playwrightProxy.server}\x1b[0m (User: ${playwrightProxy.username ? '***' : 'None'})`);
    }


    const browser = await chromium.launch({
        headless,
        proxy: playwrightProxy,
        args: [
            '--disable-blink-features=AutomationControlled',
            '--no-sandbox',
            '--disable-setuid-sandbox'
        ]
    });

    const context = await browser.newContext({
        viewport: { width: 1366, height: 900 },
        userAgent: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        locale: 'vi-VN',
        proxy: playwrightProxy
    });

    if (playwrightProxy && playwrightProxy.username && playwrightProxy.password) {
        await context.setHTTPCredentials({
            username: playwrightProxy.username,
            password: playwrightProxy.password
        });
    }

    // 🛡️ Kiểm tra & Xác thực IP thực tế của chính trình duyệt Playwright vừa khởi tạo
    try {
        const verifyPage = await context.newPage();
        const ipRes = await verifyPage.goto('https://api.ipify.org/?format=json', { timeout: 8000 }).catch(() => null);
        if (ipRes && ipRes.ok()) {
            const body = await ipRes.json().catch(() => null);
            if (body?.ip) {
                console.log(`[🛡️ Playwright Outbound IP] IP thực tế của toàn bộ request: \x1b[32m${body.ip}\x1b[0m ${playwrightProxy ? '(Đã qua Proxy 100% ✔)' : '(Trực tiếp)'}`);
            }
        }
        await verifyPage.close().catch(() => {});
    } catch {}


    let allResults = [];


    try {
        if (mode === 'feed' || mode === 'latest') {
            // Chế độ 1: Cào Bảng tin mới nhất
            allResults = await scrapeLatestFeed(context, {
                maxPosts: max_posts,
                startDate: start_date,
                endDate: end_date,
                onlyVietnamese: only_vietnamese,
                onItemCollected,
                abortSignal
            });
        } else {
            // Chế độ 2: Cào theo từ khóa tìm kiếm
            const list = (Array.isArray(keywords) ? keywords : [keywords]).filter(Boolean);
            console.log(`[*] Bắt đầu cào song song ${list.length} từ khóa với ${concurrency} luồng...`);
            allResults = await runConcurrentPool(list, concurrency, (kw) =>
                scrapeKeywordWorker(context, {
                    keyword: kw,
                    maxPosts: max_posts,
                    searchFilter: search_filter,
                    startDate: start_date,
                    endDate: end_date,
                    onlyVietnamese: only_vietnamese,
                    onItemCollected,
                    abortSignal
                }),
                abortSignal
            );
        }
    } finally {
        try { await browser.close(); } catch {}
    }

    return allResults;
}



