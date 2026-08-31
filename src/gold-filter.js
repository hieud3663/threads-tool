/**
 * 💎 MODULE PHÂN LOẠI & LỌC DỮ LIỆU CHẤT LƯỢNG CAO (DATA GOLD)
 * 
 * Tiêu chí đánh giá bài viết Gold:
 * 1. Chiều sâu & Độ dài nội dung: Tối thiểu 120 ký tự (hoặc >= 25 từ)
 * 2. Chống Spam & Rác: Loại bỏ link tiếp thị liên kết (shopee, lazada, tiktok shop rác), cờ bạc, lừa đảo
 * 3. Chống bài lặp vô nghĩa: Loại bỏ các bài gõ ký tự lặp (vd: 'aaaaaa', '......')
 * 4. Bảo tồn đa dạng ngôn ngữ: Chấp nhận mọi văn phong (tâm sự, review, slang đời thường, chia sẻ)
 */

export const DEFAULT_GOLD_CRITERIA = {
    min_chars: 120,
    min_words: 25,
    min_likes: 0,
    filter_spam: true,
    filter_repetitive: true
};

/**
 * Kiểm tra xem một bài viết có đạt chuẩn "Data Gold" hay không
 * @param {Object} post 
 * @param {Object} [customCriteria={}] 
 * @returns {boolean}
 */
export function isGoldPost(post, customCriteria = {}) {
    if (!post || typeof post !== 'object') return false;

    const criteria = { ...DEFAULT_GOLD_CRITERIA, ...customCriteria };
    const text = (post.text || '').trim();

    // 1. Kiểm tra độ dài ký tự
    if (text.length < (criteria.min_chars || 120)) {
        return false;
    }

    // 2. Kiểm tra số lượng từ (đảm bảo bài viết có nội dung thực tế)
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length < (criteria.min_words || 25)) {
        return false;
    }

    // 3. Kiểm tra lượt tương tác tối thiểu (nếu cấu hình)
    const likes = post.stats?.likes || 0;
    if (criteria.min_likes > 0 && likes < criteria.min_likes) {
        return false;
    }

    // 4. Lọc bỏ Spam, Link Affiliate, Cờ bạc & Lừa đảo
    if (criteria.filter_spam) {
        const spamPattern = /(shope\.ee|s\.shopee\.vn|shorten\.asia|s\.lazada\.vn|vt\.tiktok\.com|t\.me\/|kubet|thabet|nohu|taixiu|banca|gamebai|slotgame|nhacai|fb88|w88|fun88|keonhacai|vaynhanh|vaytien|tuvantaichinh|vieclamonline|tuyendungketoan|tuyenctv)/i;
        if (spamPattern.test(text)) {
            return false;
        }

        // Nếu bài viết chứa hơn 2 đường link ngoài -> Nguy cơ cao là bài spam
        const urlMatches = text.match(/https?:\/\/[^\s]+/g) || [];
        if (urlMatches.length >= 2) {
            return false;
        }
    }

    // 5. Lọc bỏ ký tự lặp vô nghĩa (vd: aaaaaa, !!!!!, ?????, ........)
    if (criteria.filter_repetitive) {
        const repetitivePattern = /(.)\1{7,}/; // Ký tự lặp lại 8 lần liên tiếp
        if (repetitivePattern.test(text)) {
            return false;
        }
    }

    return true;
}

/**
 * Lọc và bóc tách danh sách các bài viết Gold từ tập dữ liệu bất kỳ
 * @param {Array<Object>} posts 
 * @param {Object} [criteria={}] 
 * @returns {Array<Object>}
 */
export function filterGoldDataset(posts, criteria = {}) {
    if (!Array.isArray(posts)) return [];
    return posts.filter(post => isGoldPost(post, criteria));
}
