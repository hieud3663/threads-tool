<div align="center">

# ⚡ THREADS SCRAPER PRO

**Động cơ cào dữ liệu Meta Threads (threads.net) đa luồng thế hệ mới kết hợp Web Dashboard Real-time.**  
*100% No Login • 100% No Captcha • Chặn bắt trực tiếp Meta GraphQL • Lọc bài viết "Data Gold" thông minh*

[![Node.js Version](https://img.shields.io/badge/node.js-v18%2B-339933?style=for-the-badge&logo=node.js&logoColor=white)](https://nodejs.org)
[![Playwright](https://img.shields.io/badge/Playwright-v1.50%2B-2EAD33?style=for-the-badge&logo=playwright&logoColor=white)](https://playwright.dev)
[![Express](https://img.shields.io/badge/Express-v4.21%2B-000000?style=for-the-badge&logo=express&logoColor=white)](https://expressjs.com)
[![WebSocket](https://img.shields.io/badge/WebSocket-0ms_Streaming-010101?style=for-the-badge&logo=socketdotio&logoColor=white)](https://github.com/websockets/ws)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg?style=for-the-badge)](LICENSE)

<br/>

[🌟 Tính Năng Nổi Bật](#-tính-năng-nổi-bật) •
[🚀 Cài Đặt & Khởi Chạy](#-cài-đặt--khởi-chạy) •
[🖥️ Giao Diện Web Dashboard](#-giao-diện-web-dashboard) •
[💎 Động Cơ Data Gold](#-động-cơ-data-gold) •
[⚙️ Cấu Hình](#️-hướng-dẫn-cấu-hình) •
[📡 API & WebSocket](#-api--websocket-documentation)

---

</div>

## 📖 Giới Thiệu

**Threads Scraper Pro** là giải pháp thu thập dữ liệu chuyên sâu và thời gian thực dành riêng cho nền tảng mạng xã hội **Threads (Meta)**. 

Bằng sự kết hợp giữa **Playwright Headless Browser** và cơ chế **GraphQL Interception đảo ngược**, công cụ này bóc tách trực tiếp các gói tin JSON nội bộ của Meta Threads mà không cần giả lập click DOM nặng nề, giúp tốc độ thu thập dữ liệu đạt mức tối đa mà không lo checkpoint, captcha hay khóa tài khoản.

---

## 🌟 Tính Năng Nổi Bật

| Tính Năng | Chi Tiết Kỹ Thuật |
| :--- | :--- |
| **⚡ Hybrid GraphQL Interception** | Lắng nghe và giải mã trực tiếp luồng phản hồi API GraphQL của Meta Threads, thu thập đầy đủ metadata và chỉ số tương tác. |
| **🛡️ 100% No Login & No Captcha** | Hoạt động hoàn toàn trên luồng dữ liệu công khai, không cần đăng nhập tài khoản Instagram/Threads, tránh rủi ro checkpoint. |
| **🌐 Web Dashboard Hiện Đại** | Giao diện Dark Mode Glassmorphism trực quan, theo dõi tiến độ cào, xem log real-time và quản lý bài viết thuận tiện. |
| **⚡ Real-time WebSocket Streaming** | Truyền tải dữ liệu thu thập về giao diện người dùng với độ trễ **0ms**, cập nhật bảng bài viết ngay khi vừa cào được. |
| **💎 Bộ Lọc "Data Gold" Độc Lập** | Thuật toán phân loại nội dung chất lượng cao: lọc bỏ bài ngắn, rác affiliate (Shopee/Lazada), cờ bạc, lừa đảo và spam ký tự lặp. |
| **🇻🇳 Bộ Lọc Tiếng Việt Chuyên Sâu** | Nhận diện tiếng Việt chuẩn xác, loại trừ bài viết tiếng Anh, ký tự tượng hình (Trung, Nhật, Hàn, Thái, Ả Rập, Nga). |
| **📚 Thư Viện 180+ Từ Khóa Mẫu** | Tích hợp sẵn 180+ từ khóa phân theo 7 nhóm chủ đề hot nhất Việt Nam (Thời sự, Xã hội, Kinh tế, AI, Showbiz, Thể thao, Du lịch). |
| **📅 Lọc Khoảng Ngày Linh Hoạt** | Hỗ trợ lọc theo khoảng ngày (`start_date`, `end_date`) với khả năng nhận diện thời gian tương đối (`2h`, `3d`, `1w`) và ISO 8601. |
| **🧹 Làm Sạch & Chống Trùng Lặp** | Tự động loại bỏ Unicode Line Separators (`\u2028`, `\u2029`) tránh lỗi format, khử trùng lặp theo ID bài viết. |
| **📊 Xuất File Đa Định Dạng** | Xuất đồng thời **JSON chuẩn UTF-8** và **CSV chuẩn UTF-8 BOM** (mở trực tiếp trên Microsoft Excel không bị lỗi font Tiếng Việt). |

---

## 🏗️ Kiến Trúc Hệ Thống

```mermaid
flowchart TD
    subgraph Meta_Threads["🌐 Nền tảng Meta Threads"]
        HTTP_FEED["Bảng tin Khám phá (Feed)"]
        HTTP_SEARCH["Tìm kiếm Từ khóa (Search)"]
        GQL_API["Meta Threads GraphQL API"]
    end

    subgraph Core_Scraper["⚡ Động cơ Scraper (Playwright & GraphQL)"]
        PW["Playwright Headless Browser"]
        INTERCEPTOR["GraphQL Interceptor & Parser"]
        VN_FILTER["Vietnamese & Anti-foreign Filter"]
        DATE_FILTER["Date Range Normalizer"]
    end

    subgraph Backend_Server["🖥️ Backend & Processing Layer"]
        SERVER["Node.js Express Server (:3300)"]
        WS_HUB["WebSocket Hub (0ms Broadcast)"]
        GOLD_ENGINE["Data Gold Curation Engine"]
        EXPORTER["Deduplicator & CSV/JSON Exporter"]
    end

    subgraph User_Interface["💻 Web Dashboard & CLI"]
        WEB_UI["Modern Glassmorphism UI"]
        KEYWORD_DRAWER["180+ Presets Keyword Drawer"]
        DATA_TABLE["Dual Tab: Raw Posts & Data Gold"]
        CLI["CLI Tool (Terminal Interface)"]
    end

    PW -->|Navigate & Auto-scroll| HTTP_FEED & HTTP_SEARCH
    HTTP_FEED & HTTP_SEARCH -->|Emit responses| GQL_API
    GQL_API -->|Intercept JSON packets| INTERCEPTOR
    INTERCEPTOR --> VN_FILTER --> DATE_FILTER
    DATE_FILTER -->|Stream items| WS_HUB
    DATE_FILTER --> GOLD_ENGINE
    WS_HUB -->|Real-time Socket| WEB_UI
    GOLD_ENGINE -->|Gold Dataset| EXPORTER
    DATE_FILTER -->|Raw Dataset| EXPORTER
    EXPORTER -->|Save files| Output_Files[("📁 output/ (JSON & CSV)")]
    WEB_UI <-->|REST API| SERVER
    CLI --> Core_Scraper
```

---

## 🚀 Cài Đặt & Khởi Chạy

### 1. Yêu cầu môi trường
- **Node.js**: Phiên bản `v18.0.0` trở lên
- **Trình quản lý gói**: `npm` hoặc `yarn`

### 2. Cài đặt các thư viện phụ thuộc
```bash
# Clone repository
git clone https://github.com/hieud3663/threads-tool.git
cd threads-tool

# Cài đặt thư viện
npm install

# Cài đặt trình duyệt Playwright Chromium
npx playwright install chromium
```

### 3. Khởi chạy ứng dụng

#### 🔹 Cách 1: Chạy Web Dashboard (Khuyên dùng)
```bash
npm run ui
```
> Truy cập trình duyệt tại: **`http://localhost:3300`**

#### 🔹 Cách 2: Chạy trực tiếp từ dòng lệnh (CLI)
```bash
# Chạy cào theo cấu hình trong config.json
npm start

# Hoặc truyền tham số tùy chỉnh trực tiếp qua CLI
node src/index.js --mode=search --keyword="thời sự việt nam" --max=50 --headed
```

---

## 🖥️ Giao Diện Web Dashboard

Giao diện Web Dashboard được xây dựng theo phong cách hiện đại với đầy đủ công cụ quản trị dữ liệu:

- **Bộ điều khiển trung tâm**: Tùy chỉnh chế độ (`Feed` / `Search`), danh sách từ khóa, số lượng bài cần cào, số luồng song song, bộ lọc thời gian.
- **Drawer Từ khóa mẫu**: Hơn 180+ từ khóa phân loại rõ ràng, hỗ trợ chọn nhanh chỉ bằng 1 cú click.
- **Live Terminal & Metrics**: Theo dõi log hệ thống, tốc độ cào (bài/phút), trạng thái kết nối WebSocket.
- **Tab chuyển đổi kép**: Xem và tải độc lập **Dữ liệu Thô (Raw Data)** và **Dữ liệu Chất Lượng Cao (Data Gold)**.
- **Công cụ thao tác hàng loạt**: Checkbox chọn bài viết, modal xác nhận xóa hàng loạt, nút khử trùng lặp 1-click.

---

## 💎 Động Cơ Data Gold

Module **Data Gold** (`src/gold-filter.js`) áp dụng các tiêu chuẩn phân loại khắt khe để đảm bảo dữ liệu phục vụ nghiên cứu, huấn luyện AI hoặc phân tích thị trường đạt chất lượng cao nhất:

```json
{
  "min_chars": 120,
  "min_words": 25,
  "min_likes": 0,
  "filter_spam": true,
  "filter_repetitive": true
}
```

### 🛡️ Tiêu chí loại bỏ bài viết rác:
1. **Liên kết tiếp thị (Affiliate)**: `shope.ee`, `s.shopee.vn`, `shorten.asia`, `s.lazada.vn`, `vt.tiktok.com`, `t.me/...`
2. **Cờ bạc & Game bài đổi thưởng**: `kubet`, `thabet`, `nohu`, `taixiu`, `banca`, `gamebai`, `fb88`, `w88`, `fun88`,...
3. **Lừa đảo tài chính & tuyển dụng ảo**: `vaynhanh`, `vaytien`, `tuvantaichinh`, `vieclamonline`, `tuyenctv`,...
4. **Bài viết chứa từ 2 liên kết ngoài trở lên**.
5. **Ký tự lặp vô nghĩa**: Các chuỗi ký tự lặp liên tiếp 8 lần trở lên (ví dụ: `aaaaaaa`, `........`, `???????`).

---

## ⚙️ Hướng Dẫn Cấu Hình

File cấu hình **[`config.json`](file:///d:/NODE-JS/threads-tool/config.json)** cho phép tùy biến toàn diện hành vi cào dữ liệu:

```json
{
  "mode": "search",
  "keywords": [
    "thời sự việt nam",
    "giá vàng hôm nay"
  ],
  "max_posts": 50,
  "concurrency": 3,
  "search_filter": "top",
  "start_date": "2026-08-01",
  "end_date": "2026-08-31",
  "headless": true,
  "only_vietnamese": true,
  "gold_criteria": {
    "min_chars": 120,
    "min_words": 25,
    "min_likes": 5,
    "filter_spam": true
  }
}
```

### 📋 Bảng giải thích thông số

| Tham Số | Kiểu Dữ Liệu | Mặc Định | Mô Tả |
| :--- | :--- | :--- | :--- |
| `mode` | `string` | `"search"` | Chế độ cào: `"search"` (theo từ khóa) hoặc `"feed"` (bảng tin). |
| `keywords` | `array` | `["hot trend"]` | Danh sách từ khóa cần tìm kiếm. |
| `max_posts` | `number` | `20` | Số lượng bài viết tối đa cần lấy cho mỗi từ khóa/phiên. |
| `concurrency` | `number` | `3` | Số luồng/tab trình duyệt cào song song. |
| `search_filter` | `string` | `"top"` | Bộ lọc tìm kiếm trên Threads: `"top"` (nổi bật) hoặc `"recent"` (mới nhất). |
| `start_date` | `string \| null` | `null` | Ngày bắt đầu lọc (định dạng `YYYY-MM-DD`). |
| `end_date` | `string \| null` | `null` | Ngày kết thúc lọc (định dạng `YYYY-MM-DD`). |
| `headless` | `boolean` | `true` | Chạy ẩn trình duyệt (`true`) hoặc hiện cửa sổ (`false`). |
| `only_vietnamese` | `boolean` | `true` | Bật bộ lọc chỉ lấy nội dung tiếng Việt. |
| `gold_criteria` | `object` | `{...}` | Thiết lập ngưỡng lọc cho Data Gold. |

---

## 📡 API & WebSocket Documentation

Backend cung cấp đầy đủ hệ thống RESTful API và WebSocket phục vụ tích hợp:

### 🔹 REST API Endpoints

- **`GET /api/config`**: Lấy cấu hình cào hiện tại.
- **`POST /api/config`**: Cập nhật cấu hình mới.
- **`GET /api/keywords/presets`**: Lấy danh mục 180+ từ khóa mẫu theo chủ đề.
- **`GET /api/results`**: Lấy danh sách kết quả bài viết thô (JSON).
- **`GET /api/results/gold`**: Lấy danh sách bài viết Data Gold (JSON).
- **`POST /api/results/gold/re-evaluate`**: Chạy quét và tái lọc Data Gold theo bộ tiêu chí mới.
- **`POST /api/results/deduplicate`**: Khử trùng lặp toàn bộ cơ sở dữ liệu bài viết.
- **`POST /api/results/delete-batch`**: Xóa hàng loạt bài viết theo mảng `ids`.
- **`DELETE /api/results`**: Xóa trắng toàn bộ kết quả.
- **`POST /api/scrape/start`**: Kích hoạt tiến trình cào dữ liệu.
- **`POST /api/scrape/stop`**: Dừng tiến trình cào ngay lập tức.
- **`GET /api/export/csv`**: Tải file CSV dữ liệu thô.
- **`GET /api/export/json`**: Tải file JSON dữ liệu thô.
- **`GET /api/export/gold/csv`**: Tải file CSV Data Gold.
- **`GET /api/export/gold/json`**: Tải file JSON Data Gold.

### 🔹 WebSocket Streaming (`ws://localhost:3300/ws`)

Hệ thống gửi các sự kiện theo thời gian thực tới tất cả client đang kết nối:

```typescript
// Sự kiện bài viết mới cào được
{
  type: "post",
  item: { ...PostObject },
  time: "15:42:00"
}

// Sự kiện log hệ thống
{
  message: "⚡ [GraphQL] Bắt được gói tin: 12 bài viết hợp lệ",
  type: "info" | "success" | "warning" | "error",
  time: "15:42:01"
}

// Sự kiện trạng thái tiến trình
{
  type: "status",
  isScraping: true | false,
  time: "15:42:02"
}
```

---

## 📂 Cấu Trúc Dự Án

```text
threads-tool/
├── public/                     # Giao diện Web Dashboard
│   ├── index.html              # Cấu trúc HTML giao diện & Modal
│   ├── style.css               # Thiết kế Dark Mode & Glassmorphism
│   └── app.js                  # Xử lý tương tác, WebSocket & API Client
├── src/                        # Mã nguồn Backend & Động cơ Scraper
│   ├── graphql-client.js       # Phân tích GraphQL & Interceptor Meta
│   ├── threads-scraper.js      # Điều hướng Playwright & Xử lý cào
│   ├── gold-filter.js          # Thuật toán phân loại & lọc Data Gold
│   ├── exporter.js             # Làm sạch Unicode, chống trùng & xuất CSV/JSON
│   ├── keyword-presets.js      # Danh mục 180+ từ khóa mẫu 7 chủ đề
│   ├── server.js               # Máy chủ Express & WebSocket Server
│   └── index.js                # Điểm khởi chạy CLI
├── output/                     # Thư mục chứa kết quả xuất ra (Git ignored)
│   ├── threads_results.json    # Dữ liệu bài viết thô (JSON)
│   ├── threads_results.csv     # Dữ liệu bài viết thô (CSV UTF-8 BOM)
│   ├── threads_gold.json       # Dữ liệu bài viết Gold (JSON)
│   └── threads_gold.csv        # Dữ liệu bài viết Gold (CSV UTF-8 BOM)
├── .gitignore                  # Cấu hình bỏ qua dependencies, logs & output data
├── config.json                 # Cấu hình mặc định của hệ thống
├── package.json                # Khai báo dependencies và scripts
└── README.md                   # Tài liệu hướng dẫn sử dụng chuyên nghiệp
```

---

## 📊 Cấu Trúc Dữ Liệu Bài Viết (Output Schema)

Mỗi bản ghi bài viết thu thập được có định dạng chuẩn như sau:

```json
{
  "id": "3580123456789012345",
  "keyword": "thời sự việt nam",
  "author": {
    "username": "tintuc_24h",
    "profileUrl": "https://www.threads.net/@tintuc_24h",
    "avatar": "https://scontent.cdninstagram.com/...",
    "isVerified": true
  },
  "text": "Bản tin tổng hợp thời sự trong nước và quốc tế ngày hôm nay...",
  "publishedAt": "2026-08-31T08:30:00.000Z",
  "stats": {
    "likes": 1250,
    "replies": 84,
    "reposts": 36,
    "views": 25400
  },
  "media": [
    "https://scontent.cdninstagram.com/v/t51.2885-15/..."
  ],
  "url": "https://www.threads.net/@tintuc_24h/post/3580123456789012345",
  "scrapedAt": "2026-08-31T08:42:15.123Z"
}
```

---

## ⚖️ Giấy Phép & Tuyên Bố Từ Chối Trách Nhiệm

### 📄 License
Dự án được phân phối dưới giấy phép **[MIT License](LICENSE)**. Bạn hoàn toàn tự do sử dụng, chỉnh sửa và tích hợp vào các dự án cá nhân hoặc thương mại.

### ⚠️ Disclaimer
*Dự án này được phát triển hoàn toàn vì mục đích học tập, nghiên cứu kỹ thuật và phân tích dữ liệu mở. Công cụ chỉ truy cập dữ liệu công khai trên nền tảng Threads. Tác giả không chịu trách nhiệm đối với bất kỳ hành vi lạm dụng nào vi phạm Điều khoản Dịch vụ của Meta Platforms hoặc luật bảo vệ dữ liệu hiện hành.*

---

<div align="center">

⭐ **Nếu dự án này hữu ích với bạn, đừng quên đánh giá Star trên GitHub nhé!** ⭐

Made with ❤️ by [hieud3663](https://github.com/hieud3663)

</div>
