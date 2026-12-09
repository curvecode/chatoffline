# Sóng — Bluetooth Mesh Chat

Ứng dụng nhắn tin ngoại tuyến qua **Bluetooth Low Energy (BLE)** kết hợp định tuyến mạng lưới **Mesh đa chặng (Dijkstra)**, mã hóa đầu cuối **AES-256-GCM / ECDH P-256**, khóa sinh trắc học **WebAuthn / PIN** và đồng bộ dữ liệu mã hóa lên **Firebase Firestore** khi có Internet.

- **Trang ứng dụng (GitHub Pages):** `https://curvecode.github.io/song-mesh-chat/`
- **Repository:** `https://github.com/curvecode/song-mesh-chat`

---

## Tính năng chính

- **Hoạt động hoàn toàn ngoại tuyến (Offline-first):** Mọi danh bạ thiết bị, biệt danh và lịch sử tin nhắn được lưu cục bộ trên máy (`localStorage`), tự động lưu hàng chờ (*queued*) khi thiết bị ra ngoài phạm vi và tự gửi lại ngay khi có sóng hoặc cầu nối Mesh.
- **Nhận diện duy nhất & đặt biệt danh (Alias):** Phân biệt từng thiết bị bằng địa chỉ MAC / BLE UUID và tên quảng bá gốc, cho phép gán biệt danh dễ nhớ cho các lần kết nối sau.
- **Định tuyến chuỗi Bluetooth Mesh đa chặng:** Bản đồ radar 2D kéo-thả trực quan mô phỏng phạm vi BLE (`28m`), suy hao tín hiệu RSSI (`dBm`), tự động tính đường truyền ngắn nhất qua các nút trung gian tin cậy và phát tin quảng bá toàn mạng (*Broadcast*).
- **Kết nối thực tế trên trình duyệt:**
  - Quét thiết bị BLE thật bằng **Web Bluetooth API** (Chrome / Edge trên HTTPS).
  - Tự phát hiện và nhắn tin trực tiếp giữa nhiều tab trình duyệt không cần Internet qua **BroadcastChannel**.
- **Bảo mật & Mã hóa đầu cuối (E2EE):** Cặp khóa **ECDH P-256**, đối chiếu mã an toàn **SHA-256**, mã hóa từng tin nhắn bằng **AES-256-GCM** (IV 96-bit ngẫu nhiên) kèm công cụ xem bản mã trực tiếp. Chỉ bản mã được tải lên Firestore.
- **Khóa sinh trắc học:** Hỗ trợ Face ID / Touch ID / Windows Hello qua **WebAuthn** và mã PIN 6 số băm SHA-256 dự phòng.
- **Giao diện tối giản, Dark Mode & Đa ngôn ngữ:** Hỗ trợ **Tiếng Việt** (mặc định), **English** và **日本語** cùng chế độ Sáng / Tối / Theo hệ thống và thông báo đẩy thời gian thực.

---

## Đẩy code lên GitHub (`curvecode`)

1. Tạo một repository mới trên GitHub tại [github.com/new](https://github.com/new) với tên **`song-mesh-chat`** (hoặc tên bất kỳ — workflow sẽ tự động nhận đúng đường dẫn `base`).
2. Chạy các lệnh sau trong thư mục dự án:

```bash
git init
git add .
git commit -m "Initial commit: Sóng Bluetooth Mesh Chat"
git branch -M main
git remote add origin https://github.com/curvecode/song-mesh-chat.git
git push -u origin main
```

> **Lưu ý:** Nếu bạn đặt tên repo khác `song-mesh-chat`, hãy cập nhật URL ở lệnh `git remote add origin` và trường `homepage`/`repository` trong `package.json`. File `.github/workflows/deploy-pages.yml` tự động tính `VITE_BASE_PATH` cho cả repo thường (`curvecode.github.io/<ten-repo>/`), root domain (`curvecode.github.io/`) lẫn tên miền riêng.

---

## Bật GitHub Pages & GitHub Actions

1. Mở repo trên GitHub → **Settings** → **Pages**.
2. Ở mục **Build and deployment → Source**, chọn **GitHub Actions**.
3. Workflow `.github/workflows/deploy-pages.yml` sẽ tự động kiểm tra TypeScript (`npm run lint`), build bundle (`npm run build`), tạo `404.html` + `.nojekyll` và deploy mỗi khi bạn push lên nhánh `main` (hoặc chạy thủ công ở tab **Actions → Run workflow**).

> GitHub Pages mặc định chạy trên **HTTPS**, nhờ đó **Web Bluetooth API**, **Web Crypto API** và **WebAuthn** đều hoạt động đầy đủ trên Chrome/Edge.

---

## Cấu hình Firebase (`still-alcove-hpt51`)

1. **Cho phép domain GitHub Pages (bắt buộc để đăng nhập Google):**
   - Vào [Firebase Console](https://console.firebase.google.com/project/still-alcove-hpt51/authentication/settings) → **Authentication → Settings → Authorized domains**.
   - Nhấn **Add domain** và thêm: `curvecode.github.io`.
2. **Bật thêm phương thức đăng nhập (tùy chọn):**
   - **Google Sign-In** đã sẵn sàng.
   - Nếu cần **Email/Password**, **Phone (OTP)** hoặc **Apple**, vào **Authentication → Sign-in method** và bật các provider tương ứng.
3. **Quy tắc bảo mật Firestore:**
   - Bộ rule nằm tại `firestore.rules` (tương ứng lược đồ `firebase-blueprint.json`), cô lập dữ liệu PII tại `users/{userId}/private/info` và chỉ lưu bản mã AES-256-GCM tại `users/{userId}/messages`.
   - Nên rà soát và kiểm thử lại `firestore.rules` trước khi chia sẻ ứng dụng rộng rãi.

---

## Chạy cục bộ (Local Development)

Yêu cầu **Node.js 20+** (khuyến nghị **Node 22 LTS**).

```bash
# Cài đặt thư viện
npm install

# Chạy môi trường phát triển tại http://localhost:3000
npm run dev

# Kiểm tra kiểu TypeScript
npm run lint

# Build production mặc định (base: /)
npm run build

# Build thử với đường dẫn GitHub Pages (/song-mesh-chat/)
npm run build:pages

# Xem trước bản build
npm run preview
```

---

## Công nghệ sử dụng

- **Frontend:** React 19, TypeScript, Vite 8, Tailwind CSS v4, Motion, Lucide React
- **Mật mã & Bảo mật:** Web Crypto API (`ECDH P-256`, `AES-256-GCM`, `PBKDF2`, `SHA-256`), WebAuthn
- **Kết nối cục bộ:** Web Bluetooth API, `BroadcastChannel`, thuật toán định tuyến Dijkstra
- **Backend & Đồng bộ:** Firebase Authentication, Cloud Firestore
- **CI/CD:** GitHub Actions → GitHub Pages
