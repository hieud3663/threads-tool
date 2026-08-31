/**
 * ⚡ THREADS GRAPHQL CLIENT & INTERCEPTOR MODULE
 * Kiến trúc bóc tách và chặn bắt dữ liệu GraphQL từ Meta Threads
 */

export const APP_ID = '238260118697367'; // Threads Web App ID

/**
 * Lấy token bảo mật LSD từ Threads Web
 */
export async function getLsdToken() {
    try {
        const res = await fetch('https://www.threads.net/', {
            headers: {
                'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
                'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
                'Accept-Language': 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7'
            }
        });
        const html = await res.text();
        const match = html.match(/"token":"([^"]+)"/) || html.match(/name="lsd"\s+value="([^"]+)"/);
        return match ? match[1] : null;
    } catch {
        return null;
    }
}

/**
 * Bóc tách cây dữ liệu JSON của Meta GraphQL thành danh sách bài viết chuẩn
 */
export function parseGraphQLData(jsonObj, keywordTag = '') {
    const posts = [];
    const seen = new Set();

    function walk(obj) {
        if (!obj || typeof obj !== 'object') return;

        // Nếu obj là 1 node bài viết của Threads (chứa code hoặc pk hoặc id và user)
        const isPost = (obj.code && (obj.caption || obj.user || obj.text_post_app_info)) ||
                       (obj.pk && obj.user && (obj.caption || obj.like_count !== undefined)) ||
                       (obj.id && obj.user && (obj.caption || obj.text_post_app_info));

        if (isPost) {
            const id = obj.code || String(obj.pk || obj.id || '');
            if (id && !seen.has(id)) {
                seen.add(id);
                const user = obj.user || {};
                const username = user.username || 'threads_user';
                
                // Nội dung văn bản
                let text = '';
                if (typeof obj.caption === 'string') text = obj.caption;
                else if (obj.caption && typeof obj.caption.text === 'string') text = obj.caption.text;
                else if (obj.text_post_app_info?.share_info?.quoted_post?.caption?.text) {
                    text = obj.text_post_app_info.share_info.quoted_post.caption.text;
                }

                // Thời gian đăng
                let publishedAt = null;
                const ts = obj.taken_at || obj.device_timestamp || obj.published_at;
                if (ts) {
                    publishedAt = new Date(ts > 1e11 ? ts : ts * 1000).toISOString();
                }

                // Danh sách hình ảnh / video
                const media = [];
                if (Array.isArray(obj.image_versions2?.candidates) && obj.image_versions2.candidates[0]?.url) {
                    media.push(obj.image_versions2.candidates[0].url);
                }
                if (Array.isArray(obj.carousel_media)) {
                    obj.carousel_media.forEach(item => {
                        const img = item.image_versions2?.candidates?.[0]?.url;
                        if (img && !media.includes(img)) media.push(img);
                    });
                }

                // Thống kê tương tác
                const stats = {
                    likes: obj.like_count || 0,
                    replies: obj.text_post_app_info?.direct_reply_count || obj.reply_count || 0,
                    reposts: obj.text_post_app_info?.reshare_count || obj.reshare_count || 0,
                    views: obj.view_count || null
                };

                posts.push({
                    id,
                    keyword: keywordTag,
                    author: {
                        username,
                        profileUrl: `https://www.threads.net/@${username}`,
                        avatar: user.profile_pic_url || null,
                        isVerified: !!user.is_verified
                    },
                    text: text.trim(),
                    publishedAt,
                    stats,
                    media,
                    url: `https://www.threads.net/@${username}/post/${id}`,
                    scrapedAt: new Date().toISOString()
                });
            }
        }

        // Đệ quy
        if (Array.isArray(obj)) {
            for (const item of obj) walk(item);
        } else {
            for (const key of Object.keys(obj)) {
                walk(obj[key]);
            }
        }
    }

    walk(jsonObj);
    return posts;
}

/**
 * Gắn Interceptor lắng nghe tất cả các gói tin GraphQL của Meta Threads trong Playwright
 */
export function setupGraphQLInterceptor(page, {
    keywordTag = '',
    startDate = null,
    endDate = null,
    onlyVietnamese = true,
    collectedMap,
    onItemCollected = null,
    abortSignal = null,
    isWithinDateRangeFn,
    isVietnameseTextFn
}) {
    page.on('response', async (res) => {
        const url = res.url();
        if (url.includes('graphql') || url.includes('/api/graphql')) {
            try {
                const json = await res.json();
                const gqlPosts = parseGraphQLData(json, keywordTag);
                for (const item of gqlPosts) {
                    if (abortSignal?.aborted) break;
                    if (isWithinDateRangeFn && !isWithinDateRangeFn(item.publishedAt, startDate, endDate)) continue;
                    if (onlyVietnamese && isVietnameseTextFn && item.text && !isVietnameseTextFn(item.text)) continue;

                    if (!collectedMap.has(item.id)) {
                        collectedMap.set(item.id, item);
                        if (typeof onItemCollected === 'function') {
                            try { onItemCollected(item); } catch {}
                        }
                    }
                }
            } catch {}
        }
    });
}
