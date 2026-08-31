# Threads Scraper Pro - Cào Dữ Liệu Bảng Tin & Từ Khóa Đa Luồng

Công cụ cào dữ liệu bài viết trên nền tảng **Threads (threads.net)** bằng **Node.js + Playwright** kèm **Giao diện Web Dashboard** trực quan:
* **100% Không cần đăng nhập** (No Login).
* **100% Không vướng Captcha** (No Captcha).
* **🌟 Chế độ Bảng tin mới nhất (Feed)**: Cào các bài viết mới nhất trên bảng tin khám phá.
* **🏷️ Chế độ Tìm kiếm Từ khóa (Search)**: Cào song song nhiều từ khóa đa luồng (Multi-threading).
* **Lọc theo khoảng ngày đăng** (`start_date`, `end_date`).
* **Chọn checkbox từng bài để xóa hàng loạt hoặc xóa tất cả (kèm Modal xác nhận)**.
* **Xuất Excel (CSV chuẩn UTF-8 BOM) và JSON**.

---

## 🚀 Cách chạy giao diện Web Dashboard (Khuyên dùng)

1. Khởi động server Web UI:
   ```bash
   npm run ui
   ```
2. Mở trình duyệt tại: **`http://localhost:3300`**

---

## 💻 Chạy qua dòng lệnh (CLI Mode)

```bash
# 1. Cào Bảng tin mới nhất
node src/index.js --mode=feed --max=30

# 2. Tìm kiếm theo từ khóa đa luồng
node src/index.js --mode=search --keyword="thời sự việt nam" --concurrency=3 --max=30
```

---

## ⚙️ Cấu hình trong `config.json`

```json
{
  "mode": "search",
  "keywords": [
    "thời sự",
    "việt nam",
    "hot trend",
    "thế giới",
    "chính trị việt nam",
    "thời sự việt nam"
  ],
  "max_posts": 30,
  "search_filter": "top",
  "start_date": null,
  "end_date": null,
  "concurrency": 3,
  "headless": true
}
```
