const state = {
    config: {
        mode: 'feed',
        keywords: [],
        max_posts: 30,
        concurrency: 3,
        search_filter: 'top',
        start_date: null,
        end_date: null,
        only_vietnamese: true,
        headless: true,
        gold_criteria: {
            min_chars: 120,
            min_words: 25,
            min_likes: 0,
            filter_spam: true
        },
        proxy_config: {
            enabled: false,
            url: '',
            username: '',
            password: '',
            api_key: '',
            change_ip_url: 'https://app.proxyno1.com/api/change-key-ip/{api_key}'
        }
    },
    presets: null,
    activeCategory: null,
    currentTab: 'all', // 'all' hoặc 'gold'
    rawResults: [],
    goldResults: [],
    filteredResults: [],
    selectedPostIds: new Set(),
    currentPage: 1,
    pageSize: 15,
    isScraping: false
};

// Khởi chạy khi tài liệu sẵn sàng
document.addEventListener('DOMContentLoaded', async () => {
    initRealtimeStream();
    await loadKeywordPresets();
    await loadConfig();
    await loadResults();
    await checkScrapingStatus();
    setupEventListeners();
    setupPresetListeners();
    fetchLiveIp(); // Kiểm tra IP Live tức thì
});

// 0. Kiểm tra IP Live Hệ thống (Trực tiếp hoặc Qua Proxy)
async function fetchLiveIp() {
    gatherConfigFromInputs();
    const headerText = document.getElementById('headerLiveIpText');
    const headerDot = document.getElementById('headerLiveIpDot');
    const sidebarVal = document.getElementById('sidebarLiveIp');
    const sidebarMode = document.getElementById('sidebarLiveMode');

    if (headerText) headerText.textContent = 'IP: Đang check...';
    if (headerDot) headerDot.className = 'ip-dot loading';
    if (sidebarVal) sidebarVal.textContent = 'Đang kiểm tra...';

    try {
        const res = await fetch('/api/network/live-ip', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ proxy_config: state.config.proxy_config })
        });
        const data = await res.json();

        if (data.success && data.ip) {
            const isProxy = data.mode === 'proxy';
            const displayText = `${data.ip} (${data.latencyMs}ms)`;

            if (headerText) headerText.textContent = `IP: ${data.ip}`;
            if (headerDot) headerDot.className = `ip-dot ${isProxy ? 'proxy' : 'direct'}`;
            if (sidebarVal) sidebarVal.textContent = displayText;
            if (sidebarMode) {
                sidebarMode.textContent = isProxy ? '🛡️ Qua Proxy' : '🌐 Trực tiếp';
                sidebarMode.className = `live-mode-tag ${isProxy ? 'proxy' : 'direct'}`;
            }
        } else {
            if (headerText) headerText.textContent = 'IP: Lỗi check';
            if (headerDot) headerDot.className = 'ip-dot loading';
            if (sidebarVal) sidebarVal.textContent = data.message || 'Lỗi kết nối';
        }
    } catch (err) {
        if (headerText) headerText.textContent = 'IP: Lỗi mạng';
        if (headerDot) headerDot.className = 'ip-dot loading';
        if (sidebarVal) sidebarVal.textContent = 'Không có mạng';
    }
}

async function checkScrapingStatus() {
    try {
        const res = await fetch('/api/status');
        const data = await res.json();
        setScrapingState(!!data.isScraping);
    } catch {}
}


// 1. Kiểm tra bài viết có đạt chuẩn Gold (Client-side fast validator)
function isPostGold(post) {
    if (!post || typeof post !== 'object') return false;
    const minChars = parseInt(document.getElementById('goldMinChars')?.value, 10) || 120;
    const minLikes = parseInt(document.getElementById('goldMinLikes')?.value, 10) || 0;
    const text = (post.text || '').trim();

    if (text.length < minChars) return false;
    const words = text.split(/\s+/).filter(Boolean);
    if (words.length < 25) return false;
    if (minLikes > 0 && (post.stats?.likes || 0) < minLikes) return false;

    const spamPattern = /(shope\.ee|s\.shopee\.vn|shorten\.asia|s\.lazada\.vn|vt\.tiktok\.com|t\.me\/|kubet|thabet|nohu|taixiu|banca|gamebai|slotgame|nhacai|fb88|w88|fun88|keonhacai|vaynhanh|vaytien)/i;
    if (spamPattern.test(text)) return false;

    return true;
}

// 2. Kết nối Real-time Stream: WebSocket (Độ trễ 0ms) + SSE (Dự phòng)
function initRealtimeStream() {
    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    let ws = null;
    let isWsConnected = false;
    let sse = null;

    function handleStreamData(data) {
        if (data.message) {
            appendLog(data.message, data.type, data.time);
        }

        if (data.type === 'start') {
            setScrapingState(true);
        } else if (data.type === 'status' && data.isScraping !== undefined) {
            setScrapingState(data.isScraping);
        } else if (data.type === 'post' && data.post) {
            // Realtime WebSocket: Đẩy ngay bài mới lên hàng đầu bảng với độ trễ 0ms (Lọc sạch trùng lặp)
            const newId = String(data.post.id || data.post.code || '').trim();
            const newUrl = String(data.post.url || '').trim().toLowerCase();
            const exists = state.rawResults.some(r => {
                const rId = String(r.id || r.code || '').trim();
                const rUrl = String(r.url || '').trim().toLowerCase();
                return (newId && rId && newId === rId) || (newUrl && rUrl && newUrl === rUrl);
            });

            if (!exists) {
                state.rawResults.unshift(data.post);
                if (isPostGold(data.post)) {
                    state.goldResults.unshift(data.post);
                }
                applyFilters();
                updateStats();
            }
        } else if (data.type === 'end' || (data.type === 'success' && data.message && data.message.includes('kết thúc'))) {
            setScrapingState(false);
            loadResults();
        }
    }

    function connectWebSocket() {
        try {
            ws = new WebSocket(wsUrl);

            ws.onopen = () => {
                isWsConnected = true;
            };

            ws.onmessage = (event) => {
                try {
                    const data = JSON.parse(event.data);
                    handleStreamData(data);
                } catch {}
            };

            ws.onclose = () => {
                isWsConnected = false;
                setTimeout(connectWebSocket, 2000);
            };

            ws.onerror = () => {
                if (!isWsConnected) {
                    connectSSE();
                }
            };
        } catch {
            connectSSE();
        }
    }

    function connectSSE() {
        if (sse) return;
        sse = new EventSource('/api/logs');
        sse.onmessage = (event) => {
            try {
                const data = JSON.parse(event.data);
                handleStreamData(data);
            } catch {}
        };
    }

    connectWebSocket();
}

function stripAnsi(str) {
    if (typeof str !== 'string') return String(str || '');
    return str.replace(/[\u001b\u009b][[()#;?]*(?:[0-9]{1,4}(?:;[0-9]{0,4})*)?[0-9A-ORZcf-nqry=><]/g, '')
              .replace(/\[\d+m/g, '');
}

function appendLog(msg, type = 'info', time = '') {
    const cleanMsg = stripAnsi(msg);
    const logConsole = document.getElementById('logConsole');
    if (!logConsole) return;
    const line = document.createElement('div');
    line.className = `log-line log-${type}`;
    line.textContent = `[${time || new Date().toLocaleTimeString('vi-VN')}] ${cleanMsg}`;
    logConsole.appendChild(line);
    logConsole.scrollTop = logConsole.scrollHeight;
}

// 3. Tải và đồng bộ cấu hình
async function loadConfig() {
    try {
        const res = await fetch('/api/config');
        const data = await res.json();
        if (data.success && data.config) {
            state.config = { ...state.config, ...data.config };
            renderConfigForm();
        }
    } catch (err) {
        appendLog(`Không thể tải cấu hình: ${err.message}`, 'error');
    }
}

function renderConfigForm() {
    const currentMode = state.config.mode || 'feed';
    document.querySelectorAll('.mode-tab').forEach(tab => {
        tab.classList.toggle('active', tab.dataset.mode === currentMode);
    });
    toggleKeywordsVisibility(currentMode);

    renderTags('keyword', state.config.keywords || []);

    document.getElementById('maxPosts').value = state.config.max_posts || 30;
    document.getElementById('concurrency').value = state.config.concurrency || 3;
    document.getElementById('searchFilter').value = state.config.search_filter || 'top';
    document.getElementById('startDate').value = state.config.start_date || '';
    document.getElementById('endDate').value = state.config.end_date || '';
    document.getElementById('vnOnlyToggle').checked = state.config.only_vietnamese !== false;
    document.getElementById('headlessToggle').checked = state.config.headless !== false;

    if (state.config.gold_criteria) {
        document.getElementById('goldMinChars').value = state.config.gold_criteria.min_chars || 120;
        document.getElementById('goldMinLikes').value = state.config.gold_criteria.min_likes || 0;
    }

    if (state.config.proxy_config) {
        const pc = state.config.proxy_config;
        const isEnabled = pc.enabled === true;
        const toggle = document.getElementById('proxyToggle');
        if (toggle) toggle.checked = isEnabled;
        
        document.getElementById('proxyUrl').value = pc.url || '';
        document.getElementById('proxyUser').value = pc.username || '';
        document.getElementById('proxyPass').value = pc.password || '';
        document.getElementById('proxyApiKey').value = pc.api_key || '';
        document.getElementById('proxyChangeUrl').value = pc.change_ip_url || 'https://app.proxyno1.com/api/change-key-ip/{api_key}';

        const container = document.getElementById('proxyFieldsContainer');
        const badge = document.getElementById('proxyStatusBadge');
        if (container) container.classList.toggle('hidden', !isEnabled);
        if (badge) {
            badge.className = `proxy-badge ${isEnabled ? 'on' : 'off'}`;
            badge.textContent = isEnabled ? 'Bật' : 'Tắt';
        }
    }
}


function toggleKeywordsVisibility(mode) {
    const kwGroup = document.getElementById('keywordsGroup');
    if (kwGroup) {
        if (mode === 'search') {
            kwGroup.classList.remove('hidden');
        } else {
            kwGroup.classList.add('hidden');
        }
    }
}

// 4. Tải và quản lý thư viện từ khóa mẫu
async function loadKeywordPresets() {
    try {
        const res = await fetch('/api/keywords/presets');
        const data = await res.json();
        if (data.success) {
            state.presets = data;
        }
    } catch {}
}

function setupPresetListeners() {
    const btnAll = document.getElementById('btnLoadAllPresets');
    if (btnAll) {
        btnAll.addEventListener('click', () => {
            if (!state.presets?.allKeywords) return;
            const current = new Set(state.config.keywords || []);
            state.presets.allKeywords.forEach(k => current.add(k));
            state.config.keywords = Array.from(current);
            renderTags('keyword', state.config.keywords);
            renderPresetDrawer();
            appendLog(`Đã nạp toàn bộ ${state.config.keywords.length} từ khóa mẫu vào danh sách!`, 'success');
        });
    }

    const btnClear = document.getElementById('btnClearKeywords');
    if (btnClear) {
        btnClear.addEventListener('click', () => {
            state.config.keywords = [];
            renderTags('keyword', state.config.keywords);
            renderPresetDrawer();
            appendLog('Đã xóa sạch danh sách từ khóa tìm kiếm.', 'info');
        });
    }

    document.querySelectorAll('.btn-category-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            const catKey = btn.dataset.category;
            if (state.activeCategory === catKey) {
                state.activeCategory = null;
                document.getElementById('presetKeywordsDrawer').classList.add('hidden');
                btn.classList.remove('active');
            } else {
                state.activeCategory = catKey;
                document.querySelectorAll('.btn-category-chip').forEach(b => b.classList.remove('active'));
                btn.classList.add('active');
                renderPresetDrawer();
            }
        });
    });

    const btnAddCatAll = document.getElementById('btnAddCategoryAll');
    if (btnAddCatAll) {
        btnAddCatAll.addEventListener('click', () => {
            if (!state.activeCategory || !state.presets?.categories?.[state.activeCategory]) return;
            const cat = state.presets.categories[state.activeCategory];
            const current = new Set(state.config.keywords || []);
            cat.keywords.forEach(k => current.add(k));
            state.config.keywords = Array.from(current);
            renderTags('keyword', state.config.keywords);
            renderPresetDrawer();
            appendLog(`Đã thêm toàn bộ nhóm "${cat.title}" (${cat.keywords.length} từ khóa).`, 'success');
        });
    }
}

function renderPresetDrawer() {
    const drawer = document.getElementById('presetKeywordsDrawer');
    if (!drawer) return;
    if (!state.activeCategory || !state.presets?.categories?.[state.activeCategory]) {
        drawer.classList.add('hidden');
        return;
    }

    const cat = state.presets.categories[state.activeCategory];
    document.getElementById('drawerCategoryTitle').textContent = cat.title;
    const listContainer = document.getElementById('drawerKeywordsList');
    listContainer.innerHTML = '';

    const currentKeywords = new Set(state.config.keywords || []);

    cat.keywords.forEach(kw => {
        const item = document.createElement('span');
        const isAdded = currentKeywords.has(kw);
        item.className = `preset-keyword-item ${isAdded ? 'added' : ''}`;
        item.textContent = isAdded ? `✓ ${kw}` : `+ ${kw}`;
        item.addEventListener('click', () => {
            const current = new Set(state.config.keywords || []);
            if (current.has(kw)) {
                current.delete(kw);
            } else {
                current.add(kw);
            }
            state.config.keywords = Array.from(current);
            renderTags('keyword', state.config.keywords);
            renderPresetDrawer();
        });
        listContainer.appendChild(item);
    });

    drawer.classList.remove('hidden');
}

// 5. Tải kết quả bài viết
async function loadResults() {
    try {
        const res = await fetch('/api/results');
        const data = await res.json();
        if (data.success) {
            state.rawResults = data.results || [];
            state.goldResults = state.rawResults.filter(isPostGold);
            updateStats();
            applyFilters();
        }
    } catch (err) {
        appendLog(`Không thể tải kết quả: ${err.message}`, 'error');
    }
}

function updateStats() {
    const total = state.rawResults.length;
    state.goldResults = state.rawResults.filter(isPostGold);
    const goldTotal = state.goldResults.length;

    const authors = new Set(state.rawResults.map(p => p.author?.username).filter(Boolean));
    const totalLikes = state.rawResults.reduce((sum, p) => sum + (p.stats?.likes || 0), 0);
    const totalReplies = state.rawResults.reduce((sum, p) => sum + (p.stats?.replies || 0), 0);

    const elTotalPosts = document.getElementById('statTotalPosts');
    if (elTotalPosts) elTotalPosts.textContent = total.toLocaleString();

    const elTotalGold = document.getElementById('statTotalGold');
    if (elTotalGold) elTotalGold.textContent = goldTotal.toLocaleString();

    const elTotalAuthors = document.getElementById('statTotalAuthors');
    if (elTotalAuthors) elTotalAuthors.textContent = authors.size.toLocaleString();

    const elTotalLikes = document.getElementById('statTotalLikes');
    if (elTotalLikes) elTotalLikes.textContent = totalLikes.toLocaleString();

    const elTotalReplies = document.getElementById('statTotalReplies');
    if (elTotalReplies) elTotalReplies.textContent = totalReplies.toLocaleString();

    const countAll = document.getElementById('countAllData');
    if (countAll) countAll.textContent = total.toLocaleString();

    const countGold = document.getElementById('countGoldData');
    if (countGold) countGold.textContent = goldTotal.toLocaleString();
}

function applyFilters() {
    const searchQuery = document.getElementById('tableSearchInput')?.value.toLowerCase().trim() || '';
    const mediaFilter = document.getElementById('filterMedia')?.value || 'all';

    const sourceData = state.currentTab === 'gold' ? state.goldResults : state.rawResults;

    state.filteredResults = sourceData.filter(post => {
        const textMatch = !searchQuery || 
            (post.text && post.text.toLowerCase().includes(searchQuery)) ||
            (post.author?.username && post.author.username.toLowerCase().includes(searchQuery)) ||
            (post.keyword && post.keyword.toLowerCase().includes(searchQuery));

        const hasMedia = Array.isArray(post.media) && post.media.length > 0;
        let mediaMatch = true;
        if (mediaFilter === 'media_only') mediaMatch = hasMedia;
        else if (mediaFilter === 'text_only') mediaMatch = !hasMedia;

        return textMatch && mediaMatch;
    });

    state.currentPage = 1;
    renderTable();
}

function renderTable() {
    const tbody = document.getElementById('tableBody');
    if (!tbody) return;

    const startIdx = (state.currentPage - 1) * state.pageSize;
    const endIdx = startIdx + state.pageSize;
    const pageItems = state.filteredResults.slice(startIdx, endIdx);

    if (pageItems.length === 0) {
        tbody.innerHTML = `
            <tr>
                <td colspan="9" class="empty-state">
                    <div class="empty-box">
                        <div class="empty-icon">${state.currentTab === 'gold' ? '💎' : '📭'}</div>
                        <p>${state.currentTab === 'gold' 
                            ? 'Chưa có bài viết nào đạt chuẩn Data Gold. Hãy bấm <strong>⚡ Quét & Tái lọc Data Gold</strong> hoặc cào thêm dữ liệu!' 
                            : (state.rawResults.length === 0 ? 'Chưa có bài viết nào. Hãy cấu hình và nhấn <strong>Bắt đầu cào</strong>!' : 'Không tìm thấy bài viết phù hợp với bộ lọc.')}</p>
                    </div>
                </td>
            </tr>
        `;
        updatePagination(0);
        updateSelectionUI();
        return;
    }

    tbody.innerHTML = pageItems.map((post, idx) => {
        const itemNumber = startIdx + idx + 1;
        const author = post.author || {};
        const stats = post.stats || {};
        const mediaCount = Array.isArray(post.media) ? post.media.length : 0;
        const formattedDate = post.publishedAt ? formatDate(post.publishedAt) : 'N/A';
        const isChecked = state.selectedPostIds.has(String(post.id));
        const isGold = isPostGold(post);

        return `
            <tr class="${isChecked ? 'selected-row' : ''}">
                <td style="text-align: center;">
                    <input type="checkbox" class="row-checkbox custom-checkbox" data-id="${post.id}" ${isChecked ? 'checked' : ''} />
                </td>
                <td><span style="color: var(--text-muted); font-size: 0.78rem;">#${itemNumber}</span></td>
                <td>
                    <div class="author-cell">
                        <img src="${author.avatar || 'https://cdn.apify.com/img/icons/anonymous_user_picture.png'}" class="author-avatar" onerror="this.src='https://cdn.apify.com/img/icons/anonymous_user_picture.png'" />
                        <div>
                            <a href="${author.profileUrl || '#'}" target="_blank" class="author-name">
                                @${author.username || 'user'}
                                ${author.isVerified ? '<span class="verified-badge" title="Đã xác minh">✔</span>' : ''}
                            </a>
                            ${isGold ? '<span class="badge-gold-tag" title="Bài viết chất lượng cao (Data Gold)">💎 GOLD</span>' : ''}
                        </div>
                    </div>
                </td>
                <td>
                    <div class="text-cell" onclick="openDetailModal(${startIdx + idx})">
                        ${escapeHtml(post.text || 'Không có nội dung')}
                    </div>
                </td>
                <td>
                    ${mediaCount > 0 ? `<button class="media-badge" onclick="openDetailModal(${startIdx + idx})">🖼️ ${mediaCount} file</button>` : '<span style="color: var(--text-muted); font-size: 0.75rem;">Text</span>'}
                </td>
                <td>
                    <div class="stats-pill">
                        <span title="Lượt thích">❤️ ${stats.likes || 0}</span>
                        <span title="Bình luận">💬 ${stats.replies || 0}</span>
                    </div>
                </td>
                <td style="font-size: 0.78rem; color: var(--text-secondary);">${formattedDate}</td>
                <td>
                    ${post.keyword ? `<span class="keyword-badge">${escapeHtml(post.keyword)}</span>` : '<span style="color: var(--text-muted);">-</span>'}
                </td>
                <td>
                    <a href="${post.url || '#'}" target="_blank" class="link-btn" title="Mở trên Threads">
                        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6M15 3h6v6M10 14L21 3"/></svg>
                    </a>
                </td>
            </tr>
        `;
    }).join('');

    updatePagination(state.filteredResults.length);
    updateSelectionUI();
}

function updateSelectionUI() {
    const btnDelete = document.getElementById('btnDeleteSelected');
    const txtDelete = document.getElementById('btnDeleteSelectedText');
    const selectAllCheckbox = document.getElementById('selectAllCheckbox');
    const count = state.selectedPostIds.size;

    if (btnDelete && txtDelete) {
        if (count > 0) {
            btnDelete.classList.remove('hidden');
            txtDelete.textContent = `Xóa đã chọn (${count})`;
        } else {
            btnDelete.classList.add('hidden');
        }
    }

    if (selectAllCheckbox) {
        const startIdx = (state.currentPage - 1) * state.pageSize;
        const endIdx = startIdx + state.pageSize;
        const pageItems = state.filteredResults.slice(startIdx, endIdx);
        if (pageItems.length > 0) {
            const allChecked = pageItems.every(p => state.selectedPostIds.has(String(p.id)));
            selectAllCheckbox.checked = allChecked;
        } else {
            selectAllCheckbox.checked = false;
        }
    }
}

function updatePagination(totalItems) {
    const totalPages = Math.ceil(totalItems / state.pageSize) || 1;
    const startIdx = totalItems === 0 ? 0 : (state.currentPage - 1) * state.pageSize + 1;
    const endIdx = Math.min(state.currentPage * state.pageSize, totalItems);

    const info = document.getElementById('paginationInfo');
    if (info) {
        info.textContent = totalItems === 0 ? 'Hiển thị 0 bài viết' : `Hiển thị ${startIdx}-${endIdx} trong tổng số ${totalItems} bài viết`;
    }

    const indicator = document.getElementById('pageIndicator');
    if (indicator) indicator.textContent = `Trang ${state.currentPage} / ${totalPages}`;

    const btnPrev = document.getElementById('btnPrevPage');
    if (btnPrev) btnPrev.disabled = state.currentPage <= 1;

    const btnNext = document.getElementById('btnNextPage');
    if (btnNext) btnNext.disabled = state.currentPage >= totalPages;
}

// 6. Gắn kết các sự kiện (Event Listeners)
function setupEventListeners() {
    // Chuyển đổi Tab (Tất cả vs Data Gold)
    document.getElementById('tabAllData')?.addEventListener('click', () => {
        state.currentTab = 'all';
        document.getElementById('tabAllData').classList.add('active');
        document.getElementById('tabGoldData').classList.remove('active');
        applyFilters();
    });

    document.getElementById('tabGoldData')?.addEventListener('click', () => {
        state.currentTab = 'gold';
        document.getElementById('tabGoldData').classList.add('active');
        document.getElementById('tabAllData').classList.remove('active');
        applyFilters();
    });

    // Chuyển đổi chế độ cào
    document.querySelectorAll('.mode-tab').forEach(tab => {
        tab.addEventListener('click', () => {
            const mode = tab.dataset.mode;
            state.config.mode = mode;
            document.querySelectorAll('.mode-tab').forEach(t => t.classList.remove('active'));
            tab.classList.add('active');
            toggleKeywordsVisibility(mode);
        });
    });

    // Nút chọn nhanh khoảng ngày
    document.querySelectorAll('.quick-dates .btn-chip').forEach(btn => {
        btn.addEventListener('click', () => {
            const days = btn.dataset.days;
            const startInput = document.getElementById('startDate');
            const endInput = document.getElementById('endDate');

            if (days === 'all') {
                startInput.value = '';
                endInput.value = '';
            } else {
                const today = new Date();
                endInput.value = today.toISOString().split('T')[0];
                if (days === '0') {
                    startInput.value = today.toISOString().split('T')[0];
                } else {
                    const past = new Date(today);
                    past.setDate(past.getDate() - parseInt(days, 10));
                    startInput.value = past.toISOString().split('T')[0];
                }
            }
        });
    });

    // Tag input cho Từ khóa
    setupTagInput('inputKeyword', 'keyword');
    setupTagInput('keywordInput', 'keyword');


    // Lưu cấu hình
    document.getElementById('btnSaveConfig')?.addEventListener('click', async () => {
        gatherConfigFromInputs();
        try {
            const res = await fetch('/api/config', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(state.config)
            });
            const data = await res.json();
            if (data.success) {
                appendLog('Đã lưu cấu hình thành công!', 'success');
            }
        } catch (err) {
            appendLog(`Lỗi lưu cấu hình: ${err.message}`, 'error');
        }
    });

    // Bắt đầu cào
    document.getElementById('btnStartScrape')?.addEventListener('click', async () => {
        if (state.isScraping) return;
        gatherConfigFromInputs();

        if (state.config.mode === 'search' && (!state.config.keywords || state.config.keywords.length === 0)) {
            alert('Vui lòng thêm ít nhất 1 từ khóa để tìm kiếm!');
            return;
        }

        try {
            setScrapingState(true);
            const res = await fetch('/api/scrape/start', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(state.config)
            });
            const data = await res.json();
            if (!data.success) {
                appendLog(data.message, 'error');
                setScrapingState(false);
            }
        } catch (err) {
            appendLog(`Không thể bắt đầu cào: ${err.message}`, 'error');
            setScrapingState(false);
        }
    });

    // Tạm dừng / Dừng cào
    document.getElementById('btnStopScrape')?.addEventListener('click', async () => {
        const btnStop = document.getElementById('btnStopScrape');
        btnStop.disabled = true;
        btnStop.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" class="spin"><circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/></svg>
            Đang dừng cào...
        `;
        try {
            const res = await fetch('/api/scrape/stop', { method: 'POST' });
            const data = await res.json();
            appendLog(data.message || 'Đã gửi yêu cầu dừng cào.', 'warning');
        } catch (err) {
            appendLog(`Lỗi gửi lệnh dừng: ${err.message}`, 'error');
            btnStop.disabled = false;
        }
    });

    // Xuất file Dữ liệu thô
    document.getElementById('btnExportCsv')?.addEventListener('click', () => {
        window.open('/api/export/csv', '_blank');
    });
    document.getElementById('btnExportJson')?.addEventListener('click', () => {
        window.open('/api/export/json', '_blank');
    });

    // Xuất file Data Gold
    document.getElementById('btnExportGoldCsv')?.addEventListener('click', () => {
        window.open('/api/export/gold/csv', '_blank');
    });
    document.getElementById('btnExportGoldJson')?.addEventListener('click', () => {
        window.open('/api/export/gold/json', '_blank');
    });

    // ⚡ Quét & Tái lọc toàn bộ Data Gold
    document.getElementById('btnReevaluateGold')?.addEventListener('click', async () => {
        const minChars = parseInt(document.getElementById('goldMinChars').value, 10) || 120;
        const minLikes = parseInt(document.getElementById('goldMinLikes').value, 10) || 0;

        appendLog('⚡ Đang quét lại toàn bộ kho dữ liệu để lọc Data Gold...', 'info');

        try {
            const res = await fetch('/api/results/gold/re-evaluate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({
                    criteria: {
                        min_chars: minChars,
                        min_words: 25,
                        min_likes: minLikes,
                        filter_spam: true
                    }
                })
            });
            const data = await res.json();
            if (data.success) {
                state.goldResults = data.results || [];
                updateStats();
                applyFilters();
                appendLog(`💎 Đã hoàn tất lọc Data Gold! Thu được ${data.goldCount} bài viết chất lượng cao từ ${data.totalRaw} bài gốc.`, 'success');
            } else {
                appendLog(`Lỗi quét Data Gold: ${data.message}`, 'error');
            }
        } catch (err) {
            appendLog(`Lỗi kết nối: ${err.message}`, 'error');
        }
    });

    // ==========================================
    // 🌐 PROXY & XOAY IP EVENT LISTENERS
    // ==========================================

    // Nút làm mới IP Live (trên Sidebar & Header)
    document.getElementById('btnRefreshLiveIp')?.addEventListener('click', fetchLiveIp);
    document.getElementById('headerLiveIpBadge')?.addEventListener('click', fetchLiveIp);

    // Toggle bật/tắt Proxy -> Tự động cập nhật Live IP
    document.getElementById('proxyToggle')?.addEventListener('change', (e) => {
        const isChecked = e.target.checked;
        const container = document.getElementById('proxyFieldsContainer');
        const badge = document.getElementById('proxyStatusBadge');
        if (container) container.classList.toggle('hidden', !isChecked);
        if (badge) {
            badge.className = `proxy-badge ${isChecked ? 'on' : 'off'}`;
            badge.textContent = isChecked ? 'Bật' : 'Tắt';
        }
        setTimeout(fetchLiveIp, 100);
    });


    // ⚡ Kiểm tra Proxy
    document.getElementById('btnCheckProxy')?.addEventListener('click', async () => {
        gatherConfigFromInputs();
        const btn = document.getElementById('btnCheckProxy');
        const badge = document.getElementById('proxyStatusBadge');
        const liveInfo = document.getElementById('proxyLiveInfo');
        const ipDisplay = document.getElementById('proxyCurrentIp');
        const pingDisplay = document.getElementById('proxyPing');

        btn.disabled = true;
        btn.textContent = '⏳ Đang test...';
        if (badge) {
            badge.className = 'proxy-badge busy';
            badge.textContent = 'Đang test...';
        }

        try {
            const res = await fetch('/api/proxy/check', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ proxy_config: state.config.proxy_config })
            });
            const data = await res.json();
            if (data.live) {
                if (liveInfo) liveInfo.classList.remove('hidden');
                if (ipDisplay) ipDisplay.textContent = data.ip || 'OK';
                if (pingDisplay) pingDisplay.textContent = `${data.latencyMs}ms`;
                if (badge) {
                    badge.className = 'proxy-badge on';
                    badge.textContent = 'Live';
                }
                appendLog(`🌐 [Proxy Live] Kết nối thành công! IP: ${data.ip} (Ping: ${data.latencyMs}ms)`, 'success');
            } else {
                if (badge) {
                    badge.className = 'proxy-badge off';
                    badge.textContent = 'Lỗi';
                }
                appendLog(`❌ [Proxy Lỗi] ${data.message || 'Không thể kết nối qua Proxy'}`, 'error');
            }
        } catch (err) {
            appendLog(`❌ Lỗi kiểm tra Proxy: ${err.message}`, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = '⚡ Kiểm tra Proxy';
        }
    });

    // 🔄 Xoay IP ngay
    document.getElementById('btnRotateProxy')?.addEventListener('click', async () => {
        gatherConfigFromInputs();
        const btn = document.getElementById('btnRotateProxy');
        const badge = document.getElementById('proxyStatusBadge');
        const liveInfo = document.getElementById('proxyLiveInfo');
        const ipDisplay = document.getElementById('proxyCurrentIp');
        const pingDisplay = document.getElementById('proxyPing');

        if (!state.config.proxy_config?.api_key) {
            alert('Vui lòng nhập API Key xoay IP của ProxyNo1 để thực hiện đổi IP!');
            return;
        }

        btn.disabled = true;
        btn.textContent = '🔄 Đang xoay...';
        if (badge) {
            badge.className = 'proxy-badge busy';
            badge.textContent = 'Đang xoay...';
        }
        appendLog('🔄 Đang gửi yêu cầu đổi IP tới hệ thống Proxy...', 'info');

        try {
            const res = await fetch('/api/proxy/rotate', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ proxy_config: state.config.proxy_config })
            });
            const data = await res.json();
            if (data.success) {
                if (liveInfo) liveInfo.classList.remove('hidden');
                if (ipDisplay) ipDisplay.textContent = data.ip || 'Mới';
                if (pingDisplay && data.latencyMs) pingDisplay.textContent = `${data.latencyMs}ms`;
                if (badge) {
                    badge.className = 'proxy-badge on';
                    badge.textContent = 'Live';
                }
                appendLog(`✨ [Xoay IP thành công] IP mới: ${data.ip || ''} ${data.isDuplicate ? '(Trùng lịch sử)' : ''}`, 'success');
                fetchLiveIp();
            } else {

                appendLog(`⚠️ [Xoay IP thất bại] ${data.message}`, 'warning');
            }
        } catch (err) {
            appendLog(`❌ Lỗi xoay IP: ${err.message}`, 'error');
        } finally {
            btn.disabled = false;
            btn.textContent = '🔄 Xoay IP ngay';
        }
    });

    // Chọn tất cả / Bỏ chọn tất cả trên trang hiện tại

    document.getElementById('selectAllCheckbox')?.addEventListener('change', (e) => {
        const isChecked = e.target.checked;
        const startIdx = (state.currentPage - 1) * state.pageSize;
        const endIdx = startIdx + state.pageSize;
        const pageItems = state.filteredResults.slice(startIdx, endIdx);

        pageItems.forEach(post => {
            if (isChecked) {
                state.selectedPostIds.add(String(post.id));
            } else {
                state.selectedPostIds.delete(String(post.id));
            }
        });

        renderTable();
    });

    // Checkbox từng hàng
    document.getElementById('tableBody')?.addEventListener('change', (e) => {
        if (e.target.classList.contains('row-checkbox')) {
            const postId = String(e.target.dataset.id);
            if (e.target.checked) {
                state.selectedPostIds.add(postId);
            } else {
                state.selectedPostIds.delete(postId);
            }

            const row = e.target.closest('tr');
            if (row) {
                row.classList.toggle('selected-row', e.target.checked);
            }

            updateSelectionUI();
        }
    });

    // Xóa các bài viết đã chọn
    document.getElementById('btnDeleteSelected')?.addEventListener('click', () => {
        const count = state.selectedPostIds.size;
        if (count === 0) return;

        showConfirmModal({
            title: '⚠️ Xác nhận xóa bài viết đã chọn',
            message: `Bạn có chắc chắn muốn xóa ${count} bài viết đã chọn không? Thao tác này sẽ xóa vĩnh viễn các bài này khỏi bảng và file lưu trữ.`,
            onConfirm: async () => {
                try {
                    const idsToDelete = Array.from(state.selectedPostIds);
                    const res = await fetch('/api/results/delete-batch', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/json' },
                        body: JSON.stringify({ ids: idsToDelete })
                    });
                    const data = await res.json();
                    if (data.success) {
                        const setDeleted = new Set(idsToDelete);
                        state.rawResults = state.rawResults.filter(p => !setDeleted.has(String(p.id)));
                        state.goldResults = state.goldResults.filter(p => !setDeleted.has(String(p.id)));
                        state.selectedPostIds.clear();
                        applyFilters();
                        updateStats();
                        appendLog(`Đã xóa thành công ${idsToDelete.length} bài viết đã chọn.`, 'info');
                    } else {
                        appendLog(`Lỗi: ${data.message}`, 'error');
                    }
                } catch (err) {
                    appendLog(`Lỗi khi xóa bài viết: ${err.message}`, 'error');
                }
            }
        });
    });

    // 🧹 Lọc bỏ trùng lặp trong dữ liệu hiện có
    document.getElementById('btnDeduplicate')?.addEventListener('click', async () => {
        try {
            const res = await fetch('/api/results/deduplicate', { method: 'POST' });
            const data = await res.json();
            if (data.success) {
                state.rawResults = data.results || [];
                state.goldResults = state.rawResults.filter(isPostGold);
                applyFilters();
                updateStats();
                if (data.removedCount > 0) {
                    appendLog(`🧹 Đã lọc sạch ${data.removedCount} bài viết trùng lặp! Còn lại ${data.remainingCount} bài độc nhất.`, 'success');
                } else {
                    appendLog('✨ Dữ liệu hiện tại hoàn toàn sạch, không có bài viết nào bị trùng lặp.', 'info');
                }
            }
        } catch (err) {
            appendLog(`Lỗi khi lọc trùng: ${err.message}`, 'error');
        }
    });

    // Xóa toàn bộ kết quả
    document.getElementById('btnClearData')?.addEventListener('click', () => {
        showConfirmModal({
            title: '⚠️ Xác nhận xóa toàn bộ dữ liệu',
            message: 'Bạn có chắc chắn muốn xóa toàn bộ kết quả bài viết đã cào không? Thao tác này sẽ xóa sạch dữ liệu trên bảng và các file JSON/CSV.',
            onConfirm: async () => {
                try {
                    const res = await fetch('/api/results', { method: 'DELETE' });
                    const data = await res.json();
                    if (data.success) {
                        state.rawResults = [];
                        state.goldResults = [];
                        state.selectedPostIds.clear();
                        applyFilters();
                        updateStats();
                        appendLog('Đã xóa sạch toàn bộ kết quả bài viết.', 'info');
                    }
                } catch (err) {
                    appendLog(`Lỗi khi xóa kết quả: ${err.message}`, 'error');
                }
            }
        });
    });

    // Làm mới
    document.getElementById('btnRefreshData')?.addEventListener('click', loadResults);

    // Xóa logs
    document.getElementById('btnClearLogs')?.addEventListener('click', () => {
        const logConsole = document.getElementById('logConsole');
        if (logConsole) logConsole.innerHTML = '';
    });

    // Tìm kiếm & lọc bảng
    document.getElementById('tableSearchInput')?.addEventListener('input', applyFilters);
    document.getElementById('filterMedia')?.addEventListener('change', applyFilters);

    // Thay đổi tiêu chí Gold -> Cập nhật trực tiếp
    document.getElementById('goldMinChars')?.addEventListener('input', () => {
        state.goldResults = state.rawResults.filter(isPostGold);
        updateStats();
        if (state.currentTab === 'gold') applyFilters();
    });
    document.getElementById('goldMinLikes')?.addEventListener('input', () => {
        state.goldResults = state.rawResults.filter(isPostGold);
        updateStats();
        if (state.currentTab === 'gold') applyFilters();
    });

    // Phân trang
    document.getElementById('btnPrevPage')?.addEventListener('click', () => {
        if (state.currentPage > 1) {
            state.currentPage--;
            renderTable();
        }
    });
    document.getElementById('btnNextPage')?.addEventListener('click', () => {
        const totalPages = Math.ceil(state.filteredResults.length / state.pageSize);
        if (state.currentPage < totalPages) {
            state.currentPage++;
            renderTable();
        }
    });

    // Modal close & Confirm Modal Handlers
    document.getElementById('btnCloseModal')?.addEventListener('click', () => {
        document.getElementById('detailModal')?.classList.remove('open');
    });

    document.getElementById('btnCancelConfirm')?.addEventListener('click', hideConfirmModal);
    document.getElementById('btnCloseConfirmModal')?.addEventListener('click', hideConfirmModal);

    window.addEventListener('click', (e) => {
        if (e.target.id === 'detailModal') {
            document.getElementById('detailModal')?.classList.remove('open');
        }
        if (e.target.id === 'confirmModal') {
            hideConfirmModal();
        }
    });
}

// Helper quản lý Modal Xác nhận
let pendingConfirmCallback = null;

function showConfirmModal({ title, message, onConfirm }) {
    if (title) document.getElementById('confirmModalTitle').textContent = title;
    if (message) document.getElementById('confirmModalMessage').textContent = message;
    pendingConfirmCallback = onConfirm;

    const modal = document.getElementById('confirmModal');
    if (!modal) return;
    modal.classList.add('open');

    const confirmBtn = document.getElementById('btnExecuteConfirm');
    if (confirmBtn) {
        const newBtn = confirmBtn.cloneNode(true);
        confirmBtn.parentNode.replaceChild(newBtn, confirmBtn);
        newBtn.addEventListener('click', async () => {
            const callback = pendingConfirmCallback;
            hideConfirmModal();
            if (typeof callback === 'function') {
                await callback();
            }
        });
    }
}

function hideConfirmModal() {
    const modal = document.getElementById('confirmModal');
    if (modal) modal.classList.remove('open');
}

// 7. Modal chi tiết bài viết
window.openDetailModal = function(itemIdx) {
    const post = state.filteredResults[itemIdx];
    if (!post) return;

    const author = post.author || {};
    const stats = post.stats || {};
    const isGold = isPostGold(post);

    document.getElementById('modalAuthor').innerHTML = `
        Bài viết của @${author.username || 'user'} 
        ${author.isVerified ? '<span class="verified-badge">✔</span>' : ''}
        ${isGold ? '<span class="badge-gold-tag">💎 DATA GOLD</span>' : ''}
    `;

    const mediaList = Array.isArray(post.media) ? post.media : [];
    let mediaHtml = '';
    if (mediaList.length > 0) {
        mediaHtml = `
            <div class="modal-media-grid">
                ${mediaList.map(m => {
                    if (m.type === 'video') {
                        return `<video src="${m.url}" controls class="modal-media-item"></video>`;
                    }
                    return `<img src="${m.url}" class="modal-media-item" loading="lazy" />`;
                }).join('')}
            </div>
        `;
    }

    const modalBody = document.getElementById('modalBody');
    modalBody.innerHTML = `
        <div class="modal-user-info">
            <img src="${author.avatar || 'https://cdn.apify.com/img/icons/anonymous_user_picture.png'}" class="modal-user-avatar" onerror="this.src='https://cdn.apify.com/img/icons/anonymous_user_picture.png'" />
            <div class="modal-user-meta">
                <div class="modal-user-name">
                    ${escapeHtml(author.name || author.username || 'User')}
                    <a href="${author.profileUrl || '#'}" target="_blank" class="modal-user-link">@${author.username}</a>
                </div>
                <div class="modal-post-time">🕒 Đăng lúc: ${post.publishedAt ? formatDate(post.publishedAt) : 'N/A'}</div>
            </div>
        </div>

        <div class="modal-post-text">${escapeHtml(post.text || 'Không có nội dung văn bản')}</div>

        ${mediaHtml}

        <div class="modal-stats-bar">
            <div class="modal-stat-item">❤️ <strong>${(stats.likes || 0).toLocaleString()}</strong> lượt thích</div>
            <div class="modal-stat-item">💬 <strong>${(stats.replies || 0).toLocaleString()}</strong> bình luận</div>
            <div class="modal-stat-item">🔁 <strong>${(stats.reposts || 0).toLocaleString()}</strong> reposts</div>
        </div>

        <div class="modal-footer-actions">
            <a href="${post.url || '#'}" target="_blank" class="btn btn-primary">🔗 Mở bài viết gốc trên Threads</a>
        </div>
    `;

    document.getElementById('detailModal').classList.add('open');
};

// 8. Quản lý Tag input
function setupTagInput(inputId, tagType) {
    const input = document.getElementById(inputId) || document.getElementById('inputKeyword');
    const btnAdd = document.getElementById('btnAddKeyword');
    if (!input) return;

    function addFromInput() {
        const val = input.value.trim().replace(/^,|,$/g, '');
        if (val) {
            const list = state.config.keywords || [];
            if (!list.includes(val)) {
                list.push(val);
                state.config.keywords = list;
                renderTags(tagType, list);
                renderPresetDrawer();
            }
            input.value = '';
        }
    }

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' || e.key === ',') {
            e.preventDefault();
            addFromInput();
        }
    });

    if (btnAdd) {
        btnAdd.addEventListener('click', (e) => {
            e.preventDefault();
            addFromInput();
        });
    }
}

function renderTags(tagType, items = []) {
    const container = document.getElementById(`${tagType}TagsContainer`) || document.getElementById('keywordTags') || document.getElementById(`${tagType}Tags`);
    if (!container) return;

    container.innerHTML = '';

    // Cập nhật số lượng từ khóa
    const countEl = document.getElementById('keywordCount') || document.getElementById('keywordCountBadge');
    if (countEl) countEl.textContent = `${items.length.toLocaleString()} từ khóa`;

    // Hiển thị tối đa 60 tags để đảm bảo mượt mà khi danh sách có 1000+ từ khóa
    const displayItems = items.slice(0, 60);
    displayItems.forEach((item, idx) => {
        const tag = document.createElement('span');
        tag.className = 'tag';
        tag.innerHTML = `
            ${escapeHtml(item)}
            <button type="button" class="tag-remove" data-index="${idx}">&times;</button>
        `;
        tag.querySelector('.tag-remove').addEventListener('click', () => {
            items.splice(idx, 1);
            state.config.keywords = items;
            renderTags(tagType, items);
            renderPresetDrawer();
        });
        container.appendChild(tag);
    });

    if (items.length > 60) {
        const moreTag = document.createElement('span');
        moreTag.className = 'tag tag-more';
        moreTag.style.background = 'rgba(99, 102, 241, 0.25)';
        moreTag.style.color = '#a5b4fc';
        moreTag.style.fontWeight = '600';
        moreTag.textContent = `+ và ${(items.length - 60).toLocaleString()} từ khóa khác...`;
        container.appendChild(moreTag);
    }
}


function gatherConfigFromInputs() {
    state.config.max_posts = parseInt(document.getElementById('maxPosts').value, 10) || 30;
    state.config.concurrency = parseInt(document.getElementById('concurrency').value, 10) || 3;
    state.config.search_filter = document.getElementById('searchFilter').value || 'top';
    state.config.start_date = document.getElementById('startDate').value || null;
    state.config.end_date = document.getElementById('endDate').value || null;
    state.config.only_vietnamese = document.getElementById('vnOnlyToggle').checked;
    state.config.headless = document.getElementById('headlessToggle').checked;

    state.config.gold_criteria = {
        min_chars: parseInt(document.getElementById('goldMinChars')?.value, 10) || 120,
        min_words: 25,
        min_likes: parseInt(document.getElementById('goldMinLikes')?.value, 10) || 0,
        filter_spam: true
    };

    state.config.proxy_config = {
        enabled: document.getElementById('proxyToggle')?.checked === true,
        url: document.getElementById('proxyUrl')?.value?.trim() || '',
        username: document.getElementById('proxyUser')?.value?.trim() || '',
        password: document.getElementById('proxyPass')?.value?.trim() || '',
        api_key: document.getElementById('proxyApiKey')?.value?.trim() || '',
        change_ip_url: document.getElementById('proxyChangeUrl')?.value?.trim() || 'https://app.proxyno1.com/api/change-key-ip/{api_key}'
    };
}


function setScrapingState(scraping) {
    state.isScraping = scraping;
    const btnStart = document.getElementById('btnStartScrape');
    const btnStop = document.getElementById('btnStopScrape');

    if (scraping) {
        btnStart.classList.add('hidden');
        btnStop.classList.remove('hidden');
        btnStop.disabled = false;
        btnStop.innerHTML = `
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="6" y="6" width="12" height="12" rx="2"/><line x1="9" y1="9" x2="9" y2="15"/><line x1="15" y1="9" x2="15" y2="15"/></svg>
            Tạm dừng / Dừng cào
        `;
    } else {
        btnStart.classList.remove('hidden');
        btnStop.classList.add('hidden');
    }
}

function formatDate(isoStr) {
    try {
        const d = new Date(isoStr);
        return d.toLocaleString('vi-VN', {
            year: 'numeric',
            month: '2-digit',
            day: '2-digit',
            hour: '2-digit',
            minute: '2-digit'
        });
    } catch {
        return isoStr;
    }
}

function escapeHtml(str) {
    if (typeof str !== 'string') return '';
    return str
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}
