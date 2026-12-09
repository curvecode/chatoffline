# Kế hoạch chuyển đổi **Sóng** sang ứng dụng Native (iOS & Android)

Tài liệu này trình bày lộ trình thực tế để đưa **Sóng — Bluetooth Mesh Chat** từ web app (React + Vite + TypeScript + Tailwind + Firebase) thành ứng dụng cài đặt native trên **iOS (App Store / TestFlight)** và **Android (Google Play / APK)** có khả năng **nhắn tin BLE trực tiếp giữa 2 điện thoại (không cần Internet)** và **chuyển tiếp đa chặng (BLE Mesh)**.

---

## 1. Tại sao cần chuyển sang Native cho BLE điện thoại–điện thoại?

Trên trình duyệt web, **Web Bluetooth API** bị giới hạn ở 3 điểm cốt lõi:
1. **Chỉ có vai trò Central (Client):** trình duyệt chỉ quét và kết nối tới thiết bị ngoại vi (như ESP32/HM-10), **không thể mở GATT Server (Peripheral)** để điện thoại khác gửi tin nhắn BLE ngược lại.
2. **Bị chặn trên iOS:** Apple không mở Web Bluetooth trên Safari hay Chrome iOS (chỉ hoạt động hạn chế qua app bên thứ ba như Bluefy).
3. **Không chạy nền:** khi khóa màn hình hoặc ẩn tab, kết nối BLE/WebRTC bị trình duyệt ngắt.

App **Native** giải quyết triệt để vì có quyền gọi trực tiếp:
- **iOS:** `CoreBluetooth` (`CBCentralManager` + `CBPeripheralManager`) và/hoặc `MultipeerConnectivity` (BLE + Wi-Fi Direct tự động, băng thông cao).
- **Android:** `BluetoothLeScanner` + `BluetoothLeAdvertiser` + `BluetoothGattServer` (hoặc Google **Nearby Connections** API).

---

## 2. So sánh các phương án chuyển đổi

| Tiêu chí | **Capacitor + React hiện tại** *(Khuyên dùng)* | React Native (Expo / Bare) | Flutter | Swift + Kotlin thuần |
| :--- | :--- | :--- | :--- | :--- |
| Tái sử dụng code hiện có | **~85–90%** (giữ nguyên toàn bộ UI, i18n, E2EE, Firebase, routing) | ~35–40% (chỉ giữ logic TS, viết lại toàn bộ UI) | 0% (viết lại bằng Dart) | 0% (viết 2 codebase) |
| BLE GATT Server + Client | **Có** (viết 1 plugin Swift + Kotlin gọn nhẹ) | Có (native module) | Có (platform channel) | Tối ưu nhất |
| Chạy nền & Thông báo đẩy | Có (APNs/FCM + Background BLE) | Có | Có | Tốt nhất |
| Thời gian ra bản MVP 2 máy chat BLE | **2–4 tuần** | 6–10 tuần | 8–12 tuần | 12–16 tuần |
| Độ phức tạp bảo trì | **Thấp** (1 repo web + iOS + Android) | Trung bình | Trung bình | Cao (2 team/ngôn ngữ) |

> **Khuyến nghị:** Dùng **Capacitor 6/7** bọc trực tiếp dự án Vite/React hiện tại (`dist/`), đồng thời tách một lớp **Transport Adapter** thống nhất (`web-bluetooth` | `native-ble` | `firebase-relay` | `webrtc-p2p`) và viết 1 Capacitor Plugin nội bộ tên `SongBleMeshPlugin` (Swift cho iOS + Kotlin cho Android).

---

## 3. Kiến trúc mục tiêu (Transport Abstraction)

```
┌──────────────────────────────────────────────────────────┐
│  React UI hiện tại (Sidebar, ChatView, MeshRadar, i18n)  │
│  + E2EE Engine (ECDH P-256 + HKDF-SHA256 + AES-256-GCM)  │
│  + Offline Queue & Delivery Receipt ACK (Chưa nhận/Đã nhận)│
└──────────────────────────┬───────────────────────────────┘
                           │ Unified Transport Interface
       ┌───────────────────┼───────────────────┬───────────────────┐
       ▼                   ▼                   ▼                   ▼
 Native BLE Mesh     Firebase E2EE       WebRTC P2P         Web Bluetooth
 (iOS Swift /        (Firestore live     (RTCDataChannel    (Desktop/Android
  Android Kotlin)     room — đã có)       — đã có)           UART — đã có)
```

### Giao thức gói tin BLE Mesh (đề xuất)
Vì MTU mặc định của BLE chỉ từ **20–512 byte** (thường đàm phán 185 byte trên iOS, 247–512 byte trên Android):
- **Service UUID thống nhất:** `6e400001-b5a3-f393-e0a9-e50e24dcca9e` (Nordic UART chuẩn — tương thích cả ESP32/HM-10) hoặc UUID riêng của Sóng.
- **2 Characteristics:**
  - `TX/WRITE` (`...0002`): Write With Response (gửi frame có xác nhận tầng GATT).
  - `RX/NOTIFY` (`...0003`): Notify (nhận frame & gói `ACK`).
- **Đóng khung (Chunking / Reassembly):**
  - Header nhỏ gọn: `[version:1B][type:1B (MSG|ACK|HELLO|KEY)][msgId:8B][ttl:1B][chunkIdx:1B][chunkTotal:1B][payload:N bytes]`
  - **TTL (Time-To-Live):** mặc định `5` chặng; mỗi nút trung gian giảm `ttl - 1`, kiểm tra cache `seenMsgIds` (LRU 500 gói) để chống lặp vô hạn (managed flooding / shortest-path).
  - **ACK đầu cuối:** chỉ máy đích giải mã được bản mã AES-256-GCM mới tạo gói `ACK(msgId)` phát ngược lại. Máy gửi chỉ đổi trạng thái từ **`Chưa nhận`** → **`Đã nhận (✓✓)`** khi nhận đúng `ACK`.

---

## 4. Lộ trình triển khai 5 giai đoạn

### Giai đoạn 1 — Chuẩn bị & Đóng gói Capacitor (3–5 ngày)
- Cài đặt `@capacitor/core`, `@capacitor/cli`, `@capacitor/ios`, `@capacitor/android`.
- Khởi tạo `capacitor.config.ts` trỏ `webDir: 'dist'`, giữ `base: './'` khi build native (không ảnh hưởng `base: '/chatoffline/'` trên GitHub Pages).
- Bổ sung plugin có sẵn:
  - `@capacitor/preferences` hoặc `@capacitor-community/sqlite` (thay `localStorage` để lưu trữ bền vững dung lượng lớn và chống iOS xóa cache).
  - `@capacitor/local-notifications` & `@capacitor/push-notifications` (FCM + APNs).
  - `@capgo/capacitor-native-biometric` (Face ID / Touch ID / Android BiometricPrompt thay thế WebAuthn).
- Chạy thử bản build đầu tiên trên Xcode Simulator / iPhone thật và Android Studio (Firebase E2EE + WebRTC hoạt động ngay lập tức).

### Giai đoạn 2 — Plugin BLE 2 chiều (Central + Peripheral) (1–2 tuần)
Xây dựng plugin native nội bộ `plugins/song-ble-mesh`:
- **API TypeScript xuất ra cho React:**
  - `startAdvertising({ deviceId, displayName, serviceUuid })`
  - `startScanning({ serviceUuid })` / `stopScanning()`
  - `connect({ peerId })` / `disconnect({ peerId })`
  - `sendFrame({ peerId, dataBase64 })`
  - Events: `peerDiscovered` (kèm **RSSI thật** tính khoảng cách thật!), `peerDisconnected`, `frameReceived`, `advertisingStateChanged`.
- **iOS (`Swift / CoreBluetooth`):**
  - `CBPeripheralManager` mở service + 2 characteristic, quảng bá `CBAdvertisementDataServiceUUIDsKey` + tên ngắn.
  - `CBCentralManager` quét theo Service UUID, đọc RSSI định kỳ, tự thương lượng MTU (`maximumWriteValueLength(for: .withResponse)`).
  - Lưu ý: iOS **ẩn địa chỉ MAC thật** (dùng `CBPeripheral.identifier` UUID cục bộ), vì vậy định danh duy nhất giữa 2 máy phải lấy từ **`deviceId` + dấu vân tay khóa công khai ECDH** trong gói `HELLO`.
- **Android (`Kotlin / Android BLE`):**
  - `BluetoothGattServer` + `BluetoothLeAdvertiser` (Peripheral) chạy song song với `BluetoothLeScanner` + `BluetoothGatt` (Central).
  - Xử lý hàng đợi tuần tự cho thao tác GATT (Android chỉ cho phép 1 lệnh write/read GATT tại một thời điểm).
  - Yêu cầu `requestMtu(512)` sau khi kết nối.

### Giai đoạn 3 — Định tuyến Mesh & Chống mất tin offline (5–7 ngày)
- Tách logic phân mảnh (chunking), ghép gói, cache `seenMsgIds` và `TTL` vào `src/lib/bleMeshProtocol.ts` (dùng chung cho cả iOS & Android).
- Triển khai **Store-and-Forward** (DTN nhẹ): khi máy trung gian giữ gói tin mã hóa cho nút chưa có mặt, tự động chuyển tiếp khi nút đó xuất hiện lại trong vùng phủ sóng.
- Trao đổi khóa ECDH P-256 tự động qua gói `HELLO`/`KEY`, lưu khóa riêng tư vào **iOS Keychain (Secure Enclave)** và **Android Keystore** thay vì `localStorage`.

### Giai đoạn 4 — Chạy nền, Quyền hệ điều hành & Tối ưu pin (4–5 ngày)
- **iOS (`Info.plist`):**
  - `NSBluetoothAlwaysUsageDescription` (mô tả rõ bằng tiếng Việt/Anh lý do cần Bluetooth để chat offline).
  - `NSFaceIDUsageDescription` (mở khóa lịch sử chat).
  - `UIBackgroundModes`: `bluetooth-central`, `bluetooth-peripheral`, `remote-notification`.
  - *Lưu ý thực tế của Apple:* khi app iOS chạy nền, quảng bá BLE sẽ chuyển Service UUID vào vùng overflow — **phải quét kèm Service UUID cụ thể** (không quét rỗng) mới đánh thức được app nền, và tốc độ quảng bá sẽ chậm hơn để tiết kiệm pin.
- **Android (`AndroidManifest.xml`):**
  - Android 12+ (API 31+): `BLUETOOTH_SCAN` (`neverForLocation`), `BLUETOOTH_ADVERTISE`, `BLUETOOTH_CONNECT`, `POST_NOTIFICATIONS`.
  - Android 10–11: `ACCESS_FINE_LOCATION` (bắt buộc để quét BLE).
  - Chạy **Foreground Service** (`connectedDevice`) với thông báo gọn nhẹ *"Sóng đang lắng nghe tin nhắn BLE"* để Android không tắt kết nối khi khóa màn hình.
- **Tối ưu pin:** áp dụng chu kỳ quét thích ứng (duty cycling: quét nhanh khi mở màn hình, giãn nhịp khi chạy nền).

### Giai đoạn 5 — Kiểm thử thực địa & Phát hành Store (4–7 ngày)
- Kiểm thử chéo tối thiểu **3 máy thật**: iPhone ↔ iPhone, Android ↔ Android, iPhone ↔ Android (2 chặng & 3 chặng, tắt 4G/Wi-Fi hoàn toàn, khóa màn hình, đi ra ngoài vùng 20–30m rồi quay lại).
- Cấu hình Firebase Authentication Native (`GoogleService-Info.plist` cho iOS, `google-services.json` cho Android, SHA-1/SHA-256 cho Google Sign-In, Apple Sign-In capability cho iOS).
- Thiết lập CI/CD build tự động (GitHub Actions / Fastlane / Codemagic).
- Rà soát `firestore.rules` và chính sách quyền riêng tư (Privacy Policy + App Store Privacy Nutrition Labels).
- Phát hành nội bộ qua **TestFlight (iOS)** và **Google Play Internal Testing / APK (Android)** trước khi mở công khai.

---

## 5. Yêu cầu công cụ & Chi phí tài khoản

| Hạng mục | Yêu cầu / Chi phí |
| :--- | :--- |
| Build & ký app iOS | Cần máy **macOS** cài Xcode mới nhất (hoặc runner macOS trên GitHub Actions / Codemagic) |
| Build & ký app Android | Windows / macOS / Linux + Android Studio (xuất APK cài thẳng miễn phí) |
| Apple Developer Program | **$99 / năm** (cần để phân phối TestFlight & App Store; test cá nhân 7 ngày qua Xcode miễn phí) |
| Google Play Console | **$25 đóng 1 lần** (nếu chỉ chia sẻ file `.apk` nội bộ thì miễn phí) |
| Firebase | Gói **Spark (miễn phí)** đủ cho thử nghiệm & quy mô nhỏ; nâng **Blaze** theo mức dùng khi mở rộng |

---

## 6. Bước nâng cao tùy chọn (sau MVP)
- **Wi-Fi Direct / MultipeerConnectivity (iOS) + Nearby Connections (Android):** tự động nâng cấp băng thông khi 2 máy ở gần để gửi ảnh/tệp nhanh hơn BLE, đồng thời giữ BLE làm lớp khám phá tiết kiệm pin.
- **Double Ratchet / X25519 (kiểu Signal):** nâng cấp từ ECDH P-256 tĩnh sang Perfect Forward Secrecy cho từng tin nhắn.
- **Tương thích phần cứng ngoài (ESP32 / LoRa Meshtastic):** dùng chung chuẩn Nordic UART để mở rộng tầm phát sóng từ 30m (BLE) lên vài km (LoRa).
