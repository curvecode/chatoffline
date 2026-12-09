import type { Language } from './types';

export interface Translations {
  appName: string;
  appTagline: string;
  nav: {
    chat: string;
    mesh: string;
    devices: string;
    settings: string;
  };
  filters: {
    all: string;
    direct: string;
    mesh: string;
    offline: string;
  };
  status: {
    direct: string;
    mesh: string;
    outOfRange: string;
    hop: string;
    hops: string;
    offlineMode: string;
    onlineReady: string;
    radioOff: string;
    syncing: string;
    synced: string;
    pendingSync: string;
    queued: string;
    relaying: string;
    delivered: string;
    failed: string;
    unverified: string;
    verified: string;
    poweredOff: string;
    connectable: string;
  };
  sidebar: {
    searchPlaceholder: string;
    broadcastTitle: string;
    broadcastSubtitle: string;
    noDevicesMatch: string;
    scanBle: string;
    lockApp: string;
    switchTheme: string;
    noMessagesYet: string;
    yourNode: string;
  };
  chat: {
    emptyTitle: string;
    emptyDesc: string;
    startFirstMessage: string;
    broadcastNotice: string;
    inputPlaceholder: string;
    inputOfflinePlaceholder: string;
    inputBroadcastPlaceholder: string;
    send: string;
    editAlias: string;
    saveAlias: string;
    cancel: string;
    aliasPlaceholder: string;
    verifyKey: string;
    inspectCipher: string;
    hideCipher: string;
    routeLabel: string;
    cipherLabel: string;
    ivLabel: string;
    offlineQueueBanner: string;
    radioOffBanner: string;
    retryQueueNow: string;
    dropLink: string;
    restoreLink: string;
    openMesh: string;
    backToList: string;
    you: string;
    savedLocally: string;
    clearHistory: string;
    confirmClear: string;
    transportDirect: string;
    transportMesh: string;
    transportTab: string;
    transportCloud: string;
    e2eeShort: string;
    cannotConnectDetail: string;
    deviceInfo: string;
    trustedRelay: string;
    autoReplySim: string;
    deleteDevice: string;
  };
  mesh: {
    title: string;
    subtitle: string;
    scanRealBle: string;
    scanning: string;
    addVirtualNode: string;
    toggleRadio: string;
    resetLayout: string;
    broadcastPing: string;
    dragHint: string;
    legendDirect: string;
    legendMesh: string;
    legendOffline: string;
    rangeLimit: string;
    selectedNode: string;
    selectNodeHint: string;
    openChat: string;
    distance: string;
    signal: string;
    route: string;
    noRoute: string;
    powerOn: string;
    powerOff: string;
    allowRelay: string;
    sourceLabel: string;
    sourceBle: string;
    sourceTab: string;
    sourceSim: string;
    multiTabTip: string;
    directCount: string;
    meshCount: string;
    offlineCount: string;
    queuedCount: string;
    bleNotSupported: string;
    bleScanSuccess: string;
    bleScanCancelled: string;
    bleDiagReady: string;
    bleDiagGloballyDisabled: string;
    bleDiagPermissionBlocked: string;
    bleDiagAdapterOff: string;
    bleDiagLinuxHint: string;
    bleDiagBrave: string;
    bleDiagFirefox: string;
    bleDiagSafari: string;
    bleDiagIOS: string;
    bleDiagIframe: string;
    bleDiagInsecure: string;
    bleGattConnected: string;
    bleGattUartReady: string;
    bleGattAdvertisingOnly: string;
    emptyRadarHint: string;
  };
  devices: {
    title: string;
    subtitle: string;
    scanRealBle: string;
    addManual: string;
    colDevice: string;
    colAddress: string;
    colStatus: string;
    colSignal: string;
    colRelay: string;
    colActions: string;
    aliasEmpty: string;
    messageBtn: string;
    renameBtn: string;
    verifyBtn: string;
    removeBtn: string;
    emptyState: string;
    addModalTitle: string;
    deviceNameLabel: string;
    deviceAliasLabel: string;
    deviceMacLabel: string;
    addConfirm: string;
  };
  settings: {
    title: string;
    subtitle: string;
    accountSection: string;
    accountDesc: string;
    signInGoogle: string;
    signOut: string;
    signedInAs: string;
    offlineGuest: string;
    emailVerified: string;
    emailNotVerified: string;
    resendVerification: string;
    tabGoogle: string;
    tabEmail: string;
    tabPhone: string;
    tabApple: string;
    emailLabel: string;
    passwordLabel: string;
    signInBtn: string;
    registerBtn: string;
    phoneLabel: string;
    phoneGuide: string;
    appleGuide: string;
    emailGuide: string;
    providerConsoleHint: string;
    syncSection: string;
    syncDesc: string;
    offlineOnlyLabel: string;
    offlineOnlyHint: string;
    autoSyncLabel: string;
    autoSyncHint: string;
    syncNow: string;
    pullFromCloud: string;
    lastSynced: string;
    neverSynced: string;
    pendingItems: string;
    signInToSync: string;
    securitySection: string;
    securityDesc: string;
    fingerprintLabel: string;
    rotateKeys: string;
    exportBackup: string;
    importBackup: string;
    biometricSection: string;
    biometricDesc: string;
    biometricAvailable: string;
    biometricUnavailable: string;
    enableWebAuthn: string;
    setPinLabel: string;
    pinPlaceholder: string;
    savePin: string;
    lockNow: string;
    disableLock: string;
    autoLockLabel: string;
    autoLockHint: string;
    notifySection: string;
    notifyDesc: string;
    pushLabel: string;
    pushHint: string;
    requestPush: string;
    pushGranted: string;
    pushDenied: string;
    soundLabel: string;
    soundHint: string;
    testNotify: string;
    appearanceSection: string;
    themeLabel: string;
    themeLight: string;
    themeDark: string;
    themeSystem: string;
    languageLabel: string;
    nodeSection: string;
    displayNameLabel: string;
    bleNameLabel: string;
    bleAddressLabel: string;
    meshRelayLabel: string;
    meshRelayHint: string;
    saveNode: string;
    copied: string;
    rulesNote: string;
  };
  safetyModal: {
    title: string;
    subtitle: string;
    yourFingerprint: string;
    peerFingerprint: string;
    combinedCode: string;
    markVerified: string;
    verifiedDone: string;
    close: string;
    algorithm: string;
  };
  lockScreen: {
    title: string;
    subtitle: string;
    unlockBiometric: string;
    usePin: string;
    enterPin: string;
    wrongPin: string;
    biometricFailed: string;
    clear: string;
  };
  toasts: {
    aliasSaved: string;
    msgQueued: string;
    queueFlushed: string;
    syncComplete: string;
    syncFailed: string;
    pullComplete: string;
    keyRotated: string;
    backupExported: string;
    backupImported: string;
    backupInvalid: string;
    pinSaved: string;
    biometricEnabled: string;
    biometricError: string;
    lockDisabled: string;
    newPeerTab: string;
    newMessage: string;
    broadcastSent: string;
    nodeSaved: string;
    deviceAdded: string;
    deviceRemoved: string;
    verificationSent: string;
    offlineCannotSync: string;
    testNotificationTitle: string;
    testNotificationBody: string;
  };
}

export const TRANSLATIONS: Record<Language, Translations> = {
  vi: {
    appName: 'Sóng',
    appTagline: 'Nhắn tin Bluetooth Mesh ngoại tuyến',
    nav: {
      chat: 'Trò chuyện',
      mesh: 'Mạng Mesh',
      devices: 'Thiết bị',
      settings: 'Cài đặt',
    },
    filters: {
      all: 'Tất cả',
      direct: 'Trực tiếp',
      mesh: 'Cầu nối',
      offline: 'Ngoài vùng',
    },
    status: {
      direct: 'Trực tiếp',
      mesh: 'Qua cầu nối',
      outOfRange: 'Ngoài phạm vi',
      hop: 'chặng',
      hops: 'chặng',
      offlineMode: 'Ngoại tuyến',
      onlineReady: 'Sẵn sàng đồng bộ',
      radioOff: 'Bluetooth đang tắt',
      syncing: 'Đang đồng bộ...',
      synced: 'Đã đồng bộ',
      pendingSync: 'chờ đồng bộ',
      queued: 'Đã lưu chờ gửi',
      relaying: 'Đang chuyển tiếp',
      delivered: 'Đã nhận qua BLE',
      failed: 'Thất bại',
      unverified: 'Chưa xác minh khóa',
      verified: 'Đã xác minh khóa',
      poweredOff: 'Thiết bị tắt',
      connectable: 'Có thể kết nối',
    },
    sidebar: {
      searchPlaceholder: 'Tìm tên, biệt danh hoặc MAC...',
      broadcastTitle: 'Phát sóng toàn mạng',
      broadcastSubtitle: 'Gửi tới mọi thiết bị trong vùng Mesh',
      noDevicesMatch: 'Không tìm thấy thiết bị phù hợp.',
      scanBle: 'Quét BLE',
      lockApp: 'Khóa ứng dụng',
      switchTheme: 'Đổi giao diện sáng/tối',
      noMessagesYet: 'Chưa có tin nhắn',
      yourNode: 'Thiết bị của bạn',
    },
    chat: {
      emptyTitle: 'Chọn một thiết bị để nhắn tin',
      emptyDesc: 'Kết nối trực tiếp qua BLE hoặc truyền tin theo chuỗi qua các thiết bị trung gian mà không cần Internet.',
      startFirstMessage: 'Bắt đầu cuộc trò chuyện được mã hóa đầu cuối AES-256-GCM.',
      broadcastNotice: 'Tin nhắn sẽ được lan truyền qua toàn bộ chuỗi Bluetooth Mesh đang hoạt động.',
      inputPlaceholder: 'Nhập tin nhắn mã hóa...',
      inputOfflinePlaceholder: 'Ngoài phạm vi — tin sẽ lưu tạm trên máy và tự gửi khi kết nối lại...',
      inputBroadcastPlaceholder: 'Nhập thông báo phát quảng bá toàn mạng Mesh...',
      send: 'Gửi',
      editAlias: 'Đặt biệt danh',
      saveAlias: 'Lưu',
      cancel: 'Hủy',
      aliasPlaceholder: 'VD: Điện thoại của Lan...',
      verifyKey: 'Xác minh E2EE',
      inspectCipher: 'Xem bản mã',
      hideCipher: 'Ẩn bản mã',
      routeLabel: 'Chuỗi định tuyến',
      cipherLabel: 'Bản mã AES-256-GCM',
      ivLabel: 'Vector IV',
      offlineQueueBanner: 'Thiết bị đang ngoài phạm vi. Mọi tin nhắn được tự động lưu trên máy và sẽ gửi ngay khi tìm thấy đường BLE hoặc cầu nối Mesh.',
      radioOffBanner: 'Bluetooth trên máy đang tắt. Bật lại để gửi các tin nhắn đang chờ.',
      retryQueueNow: 'Thử gửi lại',
      dropLink: 'Ngắt kết nối thử',
      restoreLink: 'Khôi phục sóng',
      openMesh: 'Xem trên bản đồ',
      backToList: 'Danh sách',
      you: 'Bạn',
      savedLocally: 'Lưu cục bộ',
      clearHistory: 'Xóa lịch sử chat',
      confirmClear: 'Xác nhận xóa',
      transportDirect: 'BLE trực tiếp',
      transportMesh: 'BLE Mesh',
      transportTab: 'Kênh cùng máy',
      transportCloud: 'Đồng bộ đám mây',
      e2eeShort: 'E2EE',
      cannotConnectDetail: 'Không tìm thấy tuyến trung gian nào trong phạm vi 28m.',
      deviceInfo: 'Thông tin nút mạng',
      trustedRelay: 'Cho phép làm cầu nối Mesh',
      autoReplySim: 'Tự phản hồi thử nghiệm',
      deleteDevice: 'Quên thiết bị này',
    },
    mesh: {
      title: 'Bản đồ Bluetooth Mesh',
      subtitle: 'Kéo thả các thiết bị để thử nghiệm phạm vi BLE (28m) và thuật toán định tuyến chuỗi đa chặng.',
      scanRealBle: 'Quét BLE thật',
      scanning: 'Đang quét...',
      addVirtualNode: 'Thêm nút thử',
      toggleRadio: 'Bluetooth',
      resetLayout: 'Đặt lại vị trí',
      broadcastPing: 'Phát tín hiệu',
      dragHint: 'Kéo bất kỳ nút nào vào/ra vòng 28m để xem tuyến cầu nối tự động đổi đường.',
      legendDirect: 'BLE trực tiếp (≤ 28m)',
      legendMesh: 'Chuyển tiếp Mesh (đa chặng)',
      legendOffline: 'Ngoài vùng phủ sóng',
      rangeLimit: '28m BLE',
      selectedNode: 'Chi tiết nút mạng',
      selectNodeHint: 'Nhấn vào một thiết bị trên bản đồ để xem tín hiệu, chuỗi định tuyến và cài đặt cầu nối.',
      openChat: 'Mở trò chuyện',
      distance: 'Khoảng cách',
      signal: 'Tín hiệu RSSI',
      route: 'Đường truyền tối ưu',
      noRoute: 'Không có đường truyền',
      powerOn: 'Bật sóng nút',
      powerOff: 'Tắt sóng nút',
      allowRelay: 'Cầu nối tin cậy',
      sourceLabel: 'Nguồn phát hiện',
      sourceBle: 'Web Bluetooth thật',
      sourceTab: 'Tab cùng trình duyệt',
      sourceSim: 'Thêm thủ công',
      multiTabTip: 'Mẹo: Mở thêm 1 tab trong cùng profile trình duyệt để 2 tab tự phát hiện và nhắn tin mã hóa trực tiếp không cần Internet.',
      directCount: 'Trực tiếp',
      meshCount: 'Qua cầu nối',
      offlineCount: 'Ngoài vùng',
      queuedCount: 'Tin chờ gửi',
      bleNotSupported: 'Trình duyệt hiện tại không có Web Bluetooth API. Hãy dùng Google Chrome, Microsoft Edge hoặc Opera trên máy tính/Android.',
      bleScanSuccess: 'Đã ghép nối thiết bị BLE',
      bleScanCancelled: 'Đã hủy quét Bluetooth.',
      bleDiagReady: 'Web Bluetooth sẵn sàng quét thiết bị thật ở gần.',
      bleDiagGloballyDisabled: 'Web Bluetooth đang bị tắt trong Chrome (thường gặp trên Linux hoặc cấu hình bảo mật). Mở chrome://flags/#enable-web-bluetooth → chọn Enabled → Relaunch Chrome.',
      bleDiagPermissionBlocked: 'Quyền Bluetooth bị chặn. Kiểm tra biểu tượng cài đặt bên trái thanh địa chỉ (hoặc cấp quyền Bluetooth cho Chrome trong cài đặt hệ điều hành).',
      bleDiagAdapterOff: 'Không phát hiện bộ phát Bluetooth hoặc Bluetooth trên máy đang tắt. Hãy bật Bluetooth rồi thử quét lại.',
      bleDiagLinuxHint: 'Trên Linux, nếu bấm quét báo tắt, hãy bật chrome://flags/#enable-web-bluetooth rồi khởi động lại trình duyệt.',
      bleDiagBrave: 'Trình duyệt Brave tắt Web Bluetooth mặc định để bảo vệ quyền riêng tư. Hãy bật lại trong brave://flags hoặc dùng Google Chrome / Edge.',
      bleDiagFirefox: 'Firefox chưa hỗ trợ Web Bluetooth API. Vui lòng mở trang này bằng Google Chrome hoặc Microsoft Edge.',
      bleDiagSafari: 'Safari chưa hỗ trợ Web Bluetooth API. Vui lòng mở trang này bằng Google Chrome hoặc Microsoft Edge.',
      bleDiagIOS: 'Apple hạn chế Web Bluetooth trên mọi trình duyệt iOS/iPadOS (Safari & Chrome iOS). Bạn có thể dùng trình duyệt Bluefy trên iOS hoặc Chrome trên Android/Desktop.',
      bleDiagIframe: 'Trang đang chạy trong khung nhúng (iframe) nên quyền Bluetooth có thể bị chặn. Hãy mở trực tiếp URL trong tab mới.',
      bleDiagInsecure: 'Web Bluetooth yêu cầu kết nối bảo mật HTTPS hoặc localhost.',
      bleGattConnected: 'Đã kết nối GATT',
      bleGattUartReady: 'Hỗ trợ truyền tin BLE UART',
      bleGattAdvertisingOnly: 'Đã nhận diện qua quảng bá BLE',
      emptyRadarHint: 'Chưa có thiết bị nào. Nhấn "Quét BLE thật" để tìm các thiết bị Bluetooth ở gần.',
    },
    devices: {
      title: 'Danh bạ thiết bị BLE',
      subtitle: 'Phân biệt duy nhất theo địa chỉ MAC / UUID và đặt biệt danh dễ nhớ cho các lần kết nối sau.',
      scanRealBle: 'Quét BLE thật',
      addManual: 'Thêm thủ công',
      colDevice: 'Biệt danh / Tên gốc',
      colAddress: 'Địa chỉ duy nhất',
      colStatus: 'Trạng thái kết nối',
      colSignal: 'RSSI / Khoảng cách',
      colRelay: 'Cầu nối',
      colActions: 'Thao tác',
      aliasEmpty: 'Chưa đặt biệt danh',
      messageBtn: 'Nhắn tin',
      renameBtn: 'Đổi biệt danh',
      verifyBtn: 'Khóa',
      removeBtn: 'Quên',
      emptyState: 'Chưa có thiết bị nào được lưu. Hãy quét BLE hoặc thêm thiết bị mới.',
      addModalTitle: 'Thêm thiết bị BLE mới',
      deviceNameLabel: 'Tên quảng bá BLE (duy nhất)',
      deviceAliasLabel: 'Biệt danh gợi nhớ',
      deviceMacLabel: 'Địa chỉ MAC (tự tạo nếu để trống)',
      addConfirm: 'Lưu thiết bị',
    },
    settings: {
      title: 'Cài đặt & Bảo mật',
      subtitle: 'Hoạt động hoàn toàn ngoại tuyến trên máy. Đồng bộ mã hóa lên Firebase khi có Internet.',
      accountSection: 'Tài khoản & Đăng nhập',
      accountDesc: 'Đăng nhập để sao lưu biệt danh thiết bị và lịch sử tin nhắn đã mã hóa đầu cuối lên Firebase.',
      signInGoogle: 'Tiếp tục với Google',
      signOut: 'Đăng xuất',
      signedInAs: 'Đã đăng nhập',
      offlineGuest: 'Chế độ ngoại tuyến cục bộ (chưa đăng nhập)',
      emailVerified: 'Email đã xác minh',
      emailNotVerified: 'Chưa xác minh email — cần xác minh để đồng bộ đám mây',
      resendVerification: 'Gửi lại email xác minh',
      tabGoogle: 'Google',
      tabEmail: 'Email',
      tabPhone: 'Số điện thoại',
      tabApple: 'Apple',
      emailLabel: 'Địa chỉ email',
      passwordLabel: 'Mật khẩu (tối thiểu 6 ký tự)',
      signInBtn: 'Đăng nhập',
      registerBtn: 'Đăng ký mới',
      phoneLabel: 'Số điện thoại (VD: +84901234567)',
      phoneGuide: 'Xác thực OTP qua số điện thoại yêu cầu bật Phone provider và reCAPTCHA trong Firebase Console → Authentication → Sign-in method.',
      appleGuide: 'Đăng nhập bằng Apple ID yêu cầu bật Apple provider và cấu hình Service ID trong Firebase Console → Authentication → Sign-in method.',
      emailGuide: 'Nếu báo lỗi chưa bật phương thức, hãy vào Firebase Console → Authentication → Sign-in method và bật Email/Password.',
      providerConsoleHint: 'Google Sign-In đã được cấu hình sẵn và hoạt động ngay. Các phương thức khác cần bật trong Firebase Console.',
      syncSection: 'Đồng bộ hóa đám mây (Firebase)',
      syncDesc: 'Chỉ bản mã AES-256-GCM được tải lên Firestore — máy chủ không bao giờ đọc được nội dung tin nhắn gốc.',
      offlineOnlyLabel: 'Chế độ ngoại tuyến thuần',
      offlineOnlyHint: 'Tạm dừng mọi kết nối mạng, chỉ lưu dữ liệu cục bộ trên thiết bị này.',
      autoSyncLabel: 'Tự động đồng bộ khi có Internet',
      autoSyncHint: 'Tự đẩy danh bạ biệt danh và tin nhắn mới khi phát hiện mạng trực tuyến.',
      syncNow: 'Đồng bộ ngay',
      pullFromCloud: 'Tải về từ đám mây',
      lastSynced: 'Lần đồng bộ gần nhất',
      neverSynced: 'Chưa đồng bộ',
      pendingItems: 'mục chưa đồng bộ',
      signInToSync: 'Đăng nhập bằng tài khoản đã xác minh để đồng bộ lên Firebase.',
      securitySection: 'Mã hóa đầu cuối (E2EE)',
      securityDesc: 'Sử dụng Web Crypto API với cặp khóa định danh ECDH P-256 và mã hóa tin nhắn AES-256-GCM.',
      fingerprintLabel: 'Dấu vân tay khóa công khai (SHA-256)',
      rotateKeys: 'Tạo lại cặp khóa',
      exportBackup: 'Xuất bản sao lưu JSON',
      importBackup: 'Nhập bản sao lưu',
      biometricSection: 'Khóa sinh trắc học & Mã PIN',
      biometricDesc: 'Bảo vệ lịch sử chat trên máy bằng Face ID, Touch ID, Windows Hello (WebAuthn) hoặc mã PIN 6 số.',
      biometricAvailable: 'Thiết bị hỗ trợ xác thực sinh trắc học WebAuthn.',
      biometricUnavailable: 'Khung trình duyệt này chưa khả dụng sinh trắc học trực tiếp — sử dụng mã PIN 6 số băm SHA-256.',
      enableWebAuthn: 'Đăng ký sinh trắc học',
      setPinLabel: 'Mã PIN dự phòng (6 chữ số)',
      pinPlaceholder: 'Nhập 6 chữ số',
      savePin: 'Lưu & Bật khóa',
      lockNow: 'Khóa màn hình ngay',
      disableLock: 'Tắt khóa',
      autoLockLabel: 'Tự khóa khi chuyển tab',
      autoLockHint: 'Yêu cầu xác thực lại mỗi khi quay lại ứng dụng.',
      notifySection: 'Thông báo đẩy thời gian thực',
      notifyDesc: 'Nhận thông báo khi có tin nhắn BLE/Mesh mới hoặc khi thiết bị ngoài vùng kết nối lại.',
      pushLabel: 'Thông báo trình duyệt',
      pushHint: 'Hiển thị thông báo hệ thống ngay cả khi ẩn tab.',
      requestPush: 'Bật thông báo',
      pushGranted: 'Đã cấp quyền',
      pushDenied: 'Bị trình duyệt chặn',
      soundLabel: 'Âm báo nhẹ khi nhận tin',
      soundHint: 'Phát tín hiệu âm thanh ngắn bằng Web Audio API.',
      testNotify: 'Thử thông báo',
      appearanceSection: 'Giao diện & Ngôn ngữ',
      themeLabel: 'Chế độ màu',
      themeLight: 'Sáng',
      themeDark: 'Tối',
      themeSystem: 'Hệ thống',
      languageLabel: 'Ngôn ngữ hiển thị',
      nodeSection: 'Định danh thiết bị cục bộ',
      displayNameLabel: 'Tên hiển thị của bạn',
      bleNameLabel: 'Tên quảng bá BLE',
      bleAddressLabel: 'Địa chỉ MAC cục bộ',
      meshRelayLabel: 'Tham gia chuyển tiếp mạng Mesh',
      meshRelayHint: 'Cho phép thiết bị của bạn chuyển tiếp gói tin đã mã hóa cho người khác.',
      saveNode: 'Lưu định danh',
      copied: 'Đã sao chép',
      rulesNote: 'Gợi ý bảo mật: Hãy rà soát lại file firestore.rules trước khi chia sẻ ứng dụng rộng rãi.',
    },
    safetyModal: {
      title: 'Xác minh mã hóa đầu cuối',
      subtitle: 'Đối chiếu mã an toàn 24 ký tự dưới đây khi gặp trực tiếp để đảm bảo không bị nghe lén trung gian.',
      yourFingerprint: 'Khóa của bạn',
      peerFingerprint: 'Khóa thiết bị đối tác',
      combinedCode: 'Mã an toàn phiên (SHA-256)',
      markVerified: 'Đánh dấu đã xác minh',
      verifiedDone: 'Đã xác minh an toàn',
      close: 'Đóng',
      algorithm: 'ECDH P-256 · AES-256-GCM · IV 96-bit ngẫu nhiên mỗi tin nhắn',
    },
    lockScreen: {
      title: 'Sóng đã được khóa',
      subtitle: 'Xác thực để mở lịch sử tin nhắn Bluetooth Mesh đã mã hóa.',
      unlockBiometric: 'Mở bằng sinh trắc học',
      usePin: 'Hoặc nhập mã PIN 6 số',
      enterPin: 'Nhập mã PIN 6 số',
      wrongPin: 'Mã PIN không đúng, vui lòng thử lại.',
      biometricFailed: 'Không thể xác thực sinh trắc học. Hãy thử lại hoặc dùng mã PIN.',
      clear: 'Xóa',
    },
    toasts: {
      aliasSaved: 'Đã lưu biệt danh thiết bị',
      msgQueued: 'Ngoài phạm vi — đã lưu tin vào hàng chờ ngoại tuyến',
      queueFlushed: 'Đã tự động gửi tin nhắn chờ qua BLE/Mesh',
      syncComplete: 'Đã đồng bộ dữ liệu mã hóa lên Firebase',
      syncFailed: 'Đồng bộ thất bại',
      pullComplete: 'Đã tải dữ liệu từ Firebase',
      keyRotated: 'Đã tạo cặp khóa ECDH P-256 mới',
      backupExported: 'Đã xuất tệp sao lưu cục bộ',
      backupImported: 'Đã khôi phục dữ liệu từ bản sao lưu',
      backupInvalid: 'Tệp sao lưu không hợp lệ',
      pinSaved: 'Đã lưu mã PIN và bật khóa bảo vệ',
      biometricEnabled: 'Đã đăng ký khóa sinh trắc học thành công',
      biometricError: 'Không thể đăng ký sinh trắc học trên môi trường này — hãy dùng mã PIN dự phòng',
      lockDisabled: 'Đã tắt khóa bảo vệ',
      newPeerTab: 'Phát hiện thiết bị trực tiếp ở tab khác',
      newMessage: 'Tin nhắn mới',
      broadcastSent: 'Đã phát quảng bá tới các nút trong vùng Mesh',
      nodeSaved: 'Đã cập nhật định danh thiết bị',
      deviceAdded: 'Đã thêm thiết bị vào danh bạ',
      deviceRemoved: 'Đã xóa thiết bị khỏi danh bạ',
      verificationSent: 'Đã gửi email xác minh tài khoản',
      offlineCannotSync: 'Đang ở chế độ ngoại tuyến hoặc mất kết nối mạng',
      testNotificationTitle: 'Sóng · Thử nghiệm thông báo',
      testNotificationBody: 'Kênh thông báo đẩy thời gian thực đang hoạt động bình thường.',
    },
  },
  en: {
    appName: 'Sóng',
    appTagline: 'Offline Bluetooth Mesh Chat',
    nav: {
      chat: 'Chats',
      mesh: 'Mesh Map',
      devices: 'Devices',
      settings: 'Settings',
    },
    filters: {
      all: 'All',
      direct: 'Direct',
      mesh: 'Relay',
      offline: 'Offline',
    },
    status: {
      direct: 'Direct',
      mesh: 'Mesh relay',
      outOfRange: 'Out of range',
      hop: 'hop',
      hops: 'hops',
      offlineMode: 'Offline',
      onlineReady: 'Cloud ready',
      radioOff: 'Bluetooth off',
      syncing: 'Syncing...',
      synced: 'Synced',
      pendingSync: 'pending sync',
      queued: 'Saved offline',
      relaying: 'Relaying',
      delivered: 'Delivered via BLE',
      failed: 'Failed',
      unverified: 'Unverified key',
      verified: 'Key verified',
      poweredOff: 'Node off',
      connectable: 'Connectable',
    },
    sidebar: {
      searchPlaceholder: 'Search name, alias, or MAC...',
      broadcastTitle: 'Mesh Broadcast',
      broadcastSubtitle: 'Reach every node across the mesh',
      noDevicesMatch: 'No matching devices found.',
      scanBle: 'Scan BLE',
      lockApp: 'Lock app',
      switchTheme: 'Toggle light/dark theme',
      noMessagesYet: 'No messages yet',
      yourNode: 'Your device',
    },
    chat: {
      emptyTitle: 'Select a device to chat',
      emptyDesc: 'Connect directly over BLE or chain-route messages through intermediate peers with zero internet.',
      startFirstMessage: 'Start an end-to-end encrypted AES-256-GCM conversation.',
      broadcastNotice: 'Broadcast messages flood across all active Bluetooth Mesh links.',
      inputPlaceholder: 'Type an encrypted message...',
      inputOfflinePlaceholder: 'Out of range — saved locally and auto-sent on reconnect...',
      inputBroadcastPlaceholder: 'Type a mesh-wide broadcast message...',
      send: 'Send',
      editAlias: 'Edit alias',
      saveAlias: 'Save',
      cancel: 'Cancel',
      aliasPlaceholder: 'e.g. Lan iPhone...',
      verifyKey: 'Verify E2EE',
      inspectCipher: 'Inspect cipher',
      hideCipher: 'Hide cipher',
      routeLabel: 'Routing chain',
      cipherLabel: 'AES-256-GCM ciphertext',
      ivLabel: 'IV vector',
      offlineQueueBanner: 'Peer is out of range. Messages are saved offline automatically and sent as soon as a BLE or mesh relay route returns.',
      radioOffBanner: 'Local Bluetooth radio is turned off. Re-enable to flush queued messages.',
      retryQueueNow: 'Retry now',
      dropLink: 'Simulate disconnect',
      restoreLink: 'Restore signal',
      openMesh: 'View on map',
      backToList: 'Back',
      you: 'You',
      savedLocally: 'Local only',
      clearHistory: 'Clear chat history',
      confirmClear: 'Confirm clear',
      transportDirect: 'Direct BLE',
      transportMesh: 'BLE Mesh',
      transportTab: 'Local Tab Link',
      transportCloud: 'Cloud sync',
      e2eeShort: 'E2EE',
      cannotConnectDetail: 'No intermediate relay path within 28m range.',
      deviceInfo: 'Node details',
      trustedRelay: 'Allow mesh packet relay',
      autoReplySim: 'Simulated peer reply',
      deleteDevice: 'Forget device',
    },
    mesh: {
      title: 'Bluetooth Mesh Topology',
      subtitle: 'Drag nodes to test BLE range (28m) and shortest-path multi-hop chain routing.',
      scanRealBle: 'Scan real BLE',
      scanning: 'Scanning...',
      addVirtualNode: 'Add test node',
      toggleRadio: 'Bluetooth',
      resetLayout: 'Reset layout',
      broadcastPing: 'Send ping',
      dragHint: 'Drag any node inside or outside the 28m ring to watch relay chains reroute live.',
      legendDirect: 'Direct BLE (≤ 28m)',
      legendMesh: 'Mesh relay (multi-hop)',
      legendOffline: 'Out of range',
      rangeLimit: '28m BLE',
      selectedNode: 'Selected node',
      selectNodeHint: 'Click any device node on the map to inspect RSSI, route chain, and relay settings.',
      openChat: 'Open chat',
      distance: 'Distance',
      signal: 'RSSI signal',
      route: 'Optimal path',
      noRoute: 'No route available',
      powerOn: 'Power on node',
      powerOff: 'Power off node',
      allowRelay: 'Trusted relay',
      sourceLabel: 'Discovery source',
      sourceBle: 'Real Web Bluetooth',
      sourceTab: 'Same-profile tab',
      sourceSim: 'Manual entry',
      multiTabTip: 'Tip: Open a second tab in the same browser profile to exchange real AES-256-GCM encrypted messages offline.',
      directCount: 'Direct',
      meshCount: 'Relayed',
      offlineCount: 'Offline',
      queuedCount: 'Queued',
      bleNotSupported: 'Web Bluetooth API is not exposed in this browser. Please use Google Chrome, Microsoft Edge, or Opera on Desktop/Android.',
      bleScanSuccess: 'Paired BLE device',
      bleScanCancelled: 'Bluetooth scan cancelled.',
      bleDiagReady: 'Web Bluetooth is ready to scan nearby hardware.',
      bleDiagGloballyDisabled: 'Web Bluetooth is globally disabled in Chromium (default on Linux). Open chrome://flags/#enable-web-bluetooth → set Enabled → Relaunch.',
      bleDiagPermissionBlocked: 'Bluetooth permission was blocked. Allow Bluetooth in site settings or grant OS Bluetooth access to Chrome.',
      bleDiagAdapterOff: 'No Bluetooth adapter detected or OS Bluetooth is switched off. Turn on Bluetooth and try again.',
      bleDiagLinuxHint: 'On Linux Chrome, enable chrome://flags/#enable-web-bluetooth and relaunch if scanning is disabled.',
      bleDiagBrave: 'Brave disables Web Bluetooth by default for privacy. Switch to Google Chrome or Edge to scan real BLE devices.',
      bleDiagFirefox: 'Firefox does not implement the Web Bluetooth API. Please open this page in Chrome or Edge.',
      bleDiagSafari: 'Safari does not implement the Web Bluetooth API. Please open this page in Chrome or Edge.',
      bleDiagIOS: 'iOS/iPadOS blocks Web Bluetooth in Safari and Chrome. Use Bluefy on iOS or Chrome on Android/Desktop.',
      bleDiagIframe: 'Running inside an embedded frame may block Bluetooth. Open the HTTPS URL directly in a top-level tab.',
      bleDiagInsecure: 'Web Bluetooth requires HTTPS or localhost.',
      bleGattConnected: 'GATT connected',
      bleGattUartReady: 'BLE UART messaging active',
      bleGattAdvertisingOnly: 'Paired via BLE advertising',
      emptyRadarHint: 'No devices yet. Click "Scan real BLE" to discover nearby Bluetooth hardware.',
    },
    devices: {
      title: 'BLE Device Registry',
      subtitle: 'Distinguished uniquely by MAC / hardware UUID with memorable custom aliases.',
      scanRealBle: 'Scan real BLE',
      addManual: 'Add manually',
      colDevice: 'Alias / Original name',
      colAddress: 'Unique address',
      colStatus: 'Connection state',
      colSignal: 'RSSI / Distance',
      colRelay: 'Relay',
      colActions: 'Actions',
      aliasEmpty: 'No alias set',
      messageBtn: 'Chat',
      renameBtn: 'Alias',
      verifyBtn: 'Key',
      removeBtn: 'Forget',
      emptyState: 'No saved devices yet. Scan for BLE devices or add one manually.',
      addModalTitle: 'Add BLE device',
      deviceNameLabel: 'Advertised BLE name (unique)',
      deviceAliasLabel: 'Friendly alias',
      deviceMacLabel: 'MAC address (auto-generated if blank)',
      addConfirm: 'Save device',
    },
    settings: {
      title: 'Settings & Security',
      subtitle: 'Runs completely offline on-device. Syncs encrypted history to Firebase when online.',
      accountSection: 'Account & Sign-In',
      accountDesc: 'Sign in to back up device aliases and end-to-end encrypted chat history to Firebase.',
      signInGoogle: 'Continue with Google',
      signOut: 'Sign out',
      signedInAs: 'Signed in',
      offlineGuest: 'Local offline mode (not signed in)',
      emailVerified: 'Email verified',
      emailNotVerified: 'Email not verified — verify to unlock cloud sync',
      resendVerification: 'Resend verification email',
      tabGoogle: 'Google',
      tabEmail: 'Email',
      tabPhone: 'Phone',
      tabApple: 'Apple',
      emailLabel: 'Email address',
      passwordLabel: 'Password (min 6 characters)',
      signInBtn: 'Sign in',
      registerBtn: 'Create account',
      phoneLabel: 'Phone number (e.g. +84901234567)',
      phoneGuide: 'Phone OTP auth requires enabling the Phone provider and reCAPTCHA in Firebase Console → Authentication → Sign-in method.',
      appleGuide: 'Apple Sign-In requires enabling the Apple provider and configuring a Service ID in Firebase Console → Authentication → Sign-in method.',
      emailGuide: 'If provider-disabled appears, enable Email/Password inside Firebase Console → Authentication → Sign-in method.',
      providerConsoleHint: 'Google Sign-In is pre-configured and ready now. Additional providers must be enabled in Firebase Console.',
      syncSection: 'Cloud Sync (Firebase)',
      syncDesc: 'Only AES-256-GCM ciphertexts are uploaded to Firestore — plaintext never leaves your device.',
      offlineOnlyLabel: 'Strict offline mode',
      offlineOnlyHint: 'Pause all network traffic and keep everything strictly local.',
      autoSyncLabel: 'Auto-sync when online',
      autoSyncHint: 'Automatically push aliases and new encrypted messages when connected.',
      syncNow: 'Sync now',
      pullFromCloud: 'Pull from cloud',
      lastSynced: 'Last synced',
      neverSynced: 'Never synced',
      pendingItems: 'items pending sync',
      signInToSync: 'Sign in with a verified account to enable Firebase cloud sync.',
      securitySection: 'End-to-End Encryption (E2EE)',
      securityDesc: 'Powered by Web Crypto API using ECDH P-256 identity keys and AES-256-GCM message encryption.',
      fingerprintLabel: 'Public key fingerprint (SHA-256)',
      rotateKeys: 'Rotate key pair',
      exportBackup: 'Export JSON backup',
      importBackup: 'Import backup',
      biometricSection: 'Biometric Lock & PIN',
      biometricDesc: 'Protect local chat history with Face ID, Touch ID, Windows Hello (WebAuthn), or a 6-digit PIN.',
      biometricAvailable: 'WebAuthn platform biometric authenticator is available.',
      biometricUnavailable: 'Direct platform biometrics unavailable in this frame — 6-digit SHA-256 PIN is ready.',
      enableWebAuthn: 'Register biometric',
      setPinLabel: 'Backup PIN (6 digits)',
      pinPlaceholder: 'Enter 6 digits',
      savePin: 'Save & Enable lock',
      lockNow: 'Lock now',
      disableLock: 'Disable lock',
      autoLockLabel: 'Auto-lock when switching tabs',
      autoLockHint: 'Require authentication whenever returning to the app.',
      notifySection: 'Real-Time Push Notifications',
      notifyDesc: 'Get alerted on incoming BLE/Mesh messages or when an out-of-range peer reconnects.',
      pushLabel: 'Browser notifications',
      pushHint: 'Show OS alerts even when the tab is in the background.',
      requestPush: 'Enable notifications',
      pushGranted: 'Granted',
      pushDenied: 'Blocked by browser',
      soundLabel: 'Subtle audio chime',
      soundHint: 'Play a soft synthesized tone using Web Audio API.',
      testNotify: 'Test alert',
      appearanceSection: 'Appearance & Language',
      themeLabel: 'Color mode',
      themeLight: 'Light',
      themeDark: 'Dark',
      themeSystem: 'System',
      languageLabel: 'Display language',
      nodeSection: 'Local Device Identity',
      displayNameLabel: 'Display name',
      bleNameLabel: 'BLE advertising name',
      bleAddressLabel: 'Local MAC address',
      meshRelayLabel: 'Participate in mesh relaying',
      meshRelayHint: 'Forward encrypted packets for nearby peers.',
      saveNode: 'Save identity',
      copied: 'Copied',
      rulesNote: 'Security reminder: Review and harden firestore.rules before sharing broadly.',
    },
    safetyModal: {
      title: 'Verify end-to-end encryption',
      subtitle: 'Compare this 24-character safety code in person to verify there is no man-in-the-middle.',
      yourFingerprint: 'Your key',
      peerFingerprint: 'Peer device key',
      combinedCode: 'Session safety code (SHA-256)',
      markVerified: 'Mark as verified',
      verifiedDone: 'Verified secure',
      close: 'Close',
      algorithm: 'ECDH P-256 · AES-256-GCM · Random 96-bit IV per message',
    },
    lockScreen: {
      title: 'Sóng is locked',
      subtitle: 'Authenticate to unlock your encrypted Bluetooth Mesh history.',
      unlockBiometric: 'Unlock with biometrics',
      usePin: 'Or enter 6-digit PIN',
      enterPin: 'Enter 6-digit PIN',
      wrongPin: 'Incorrect PIN, please try again.',
      biometricFailed: 'Biometric verification failed. Try again or enter PIN.',
      clear: 'Clear',
    },
    toasts: {
      aliasSaved: 'Device alias saved',
      msgQueued: 'Out of range — queued in offline outbox',
      queueFlushed: 'Auto-sent queued offline messages via BLE/Mesh',
      syncComplete: 'Encrypted data synced to Firebase',
      syncFailed: 'Sync failed',
      pullComplete: 'Pulled encrypted data from Firebase',
      keyRotated: 'Generated new ECDH P-256 key pair',
      backupExported: 'Local backup exported',
      backupImported: 'Restored data from backup',
      backupInvalid: 'Invalid backup file',
      pinSaved: 'PIN saved and app lock enabled',
      biometricEnabled: 'Biometric lock registered',
      biometricError: 'Biometrics blocked in this environment — use the 6-digit PIN fallback',
      lockDisabled: 'App lock disabled',
      newPeerTab: 'Live peer discovered in another tab',
      newMessage: 'New message',
      broadcastSent: 'Broadcast sent across active mesh nodes',
      nodeSaved: 'Local identity updated',
      deviceAdded: 'Device saved to registry',
      deviceRemoved: 'Device removed from registry',
      verificationSent: 'Verification email sent',
      offlineCannotSync: 'Offline mode is active or network is unavailable',
      testNotificationTitle: 'Sóng · Test Notification',
      testNotificationBody: 'Real-time notification channel is working properly.',
    },
  },
  ja: {
    appName: 'Sóng',
    appTagline: 'オフライン Bluetooth メッシュチャット',
    nav: {
      chat: 'チャット',
      mesh: 'メッシュ図',
      devices: 'デバイス',
      settings: '設定',
    },
    filters: {
      all: 'すべて',
      direct: '直接',
      mesh: '中継',
      offline: '圏外',
    },
    status: {
      direct: '直接接続',
      mesh: 'メッシュ中継',
      outOfRange: '範囲外',
      hop: 'ホップ',
      hops: 'ホップ',
      offlineMode: 'オフライン',
      onlineReady: '同期可能',
      radioOff: 'Bluetooth オフ',
      syncing: '同期中...',
      synced: '同期済み',
      pendingSync: '件未同期',
      queued: '送信待ち',
      relaying: '中継中',
      delivered: 'BLE 配信済み',
      failed: '失敗',
      unverified: '未検証',
      verified: '検証済み',
      poweredOff: '電源オフ',
      connectable: '接続可能',
    },
    sidebar: {
      searchPlaceholder: '名前・エイリアス・MAC を検索...',
      broadcastTitle: '全体ブロードキャスト',
      broadcastSubtitle: 'メッシュ内の全ノードへ送信',
      noDevicesMatch: '一致するデバイスがありません。',
      scanBle: 'BLE スキャン',
      lockApp: 'アプリをロック',
      switchTheme: 'テーマ切替',
      noMessagesYet: 'メッセージはまだありません',
      yourNode: 'このデバイス',
    },
    chat: {
      emptyTitle: 'デバイスを選択して開始',
      emptyDesc: 'インターネット不要で BLE 直接通信やマルチホップ中継メッセージを送信できます。',
      startFirstMessage: 'AES-256-GCM でエンドツーエンド暗号化された会話を始めましょう。',
      broadcastNotice: 'アクティブな Bluetooth メッシュ全体へメッセージを中継します。',
      inputPlaceholder: '暗号化メッセージを入力...',
      inputOfflinePlaceholder: '圏外 — 端末に保存し再接続時に自動送信します...',
      inputBroadcastPlaceholder: 'メッシュ全体への通知を入力...',
      send: '送信',
      editAlias: '別名を設定',
      saveAlias: '保存',
      cancel: 'キャンセル',
      aliasPlaceholder: '例: ランの iPhone...',
      verifyKey: '鍵を検証',
      inspectCipher: '暗号文を表示',
      hideCipher: '暗号文を隠す',
      routeLabel: '中継ルート',
      cipherLabel: 'AES-256-GCM 暗号文',
      ivLabel: 'IV ベクトル',
      offlineQueueBanner: 'デバイスは範囲外です。メッセージは自動保存され、BLE またはメッシュ経路が復旧すると即座に送信されます。',
      radioOffBanner: 'Bluetooth がオフです。オンにして待機中メッセージを送信してください。',
      retryQueueNow: '再送信',
      dropLink: '切断テスト',
      restoreLink: '接続復旧',
      openMesh: 'マップで見る',
      backToList: '戻る',
      you: '自分',
      savedLocally: 'ローカル保存',
      clearHistory: '履歴を削除',
      confirmClear: '削除を確定',
      transportDirect: 'BLE 直接',
      transportMesh: 'BLE メッシュ',
      transportTab: 'タブ間リンク',
      transportCloud: 'クラウド同期',
      e2eeShort: 'E2EE',
      cannotConnectDetail: '28m 以内に中継可能な経路が見つかりません。',
      deviceInfo: 'ノード情報',
      trustedRelay: 'メッシュ中継を許可',
      autoReplySim: 'テスト自動返信',
      deleteDevice: 'デバイスを削除',
    },
    mesh: {
      title: 'Bluetooth メッシュ構成図',
      subtitle: 'ノードをドラッグして BLE 範囲 (28m) とマルチホップ最短経路ルーティングを試せます。',
      scanRealBle: '実機 BLE スキャン',
      scanning: 'スキャン中...',
      addVirtualNode: 'テストノード追加',
      toggleRadio: 'Bluetooth',
      resetLayout: '配置リセット',
      broadcastPing: '信号テスト',
      dragHint: 'ノードを 28m リング内外に動かすと、中継経路がリアルタイムで再計算されます。',
      legendDirect: 'BLE 直接 (≤ 28m)',
      legendMesh: 'メッシュ中継 (多段)',
      legendOffline: '圏外',
      rangeLimit: '28m BLE',
      selectedNode: '選択中のノード',
      selectNodeHint: 'マップ上のデバイスをクリックすると RSSI や中継経路を確認できます。',
      openChat: 'チャットを開く',
      distance: '距離',
      signal: 'RSSI 強度',
      route: '最適ルート',
      noRoute: '経路なし',
      powerOn: 'ノード起動',
      powerOff: 'ノード停止',
      allowRelay: '信頼済み中継',
      sourceLabel: '検出元',
      sourceBle: '実機 Web Bluetooth',
      sourceTab: '同一プロファイルタブ',
      sourceSim: '手動登録',
      multiTabTip: 'ヒント: 同じブラウザプロファイルでもう1つタブを開くと、オフラインで暗号化通信を直接テストできます。',
      directCount: '直接',
      meshCount: '中継',
      offlineCount: '圏外',
      queuedCount: '待機中',
      bleNotSupported: 'このブラウザは Web Bluetooth API に対応していません。Desktop / Android の Chrome または Edge をご利用ください。',
      bleScanSuccess: 'BLE デバイスを登録しました',
      bleScanCancelled: 'スキャンをキャンセルしました。',
      bleDiagReady: 'Web Bluetooth で実機スキャン可能です。',
      bleDiagGloballyDisabled: 'Chrome で Web Bluetooth が無効です（Linux では既定で無効）。chrome://flags/#enable-web-bluetooth を Enabled にして再起動してください。',
      bleDiagPermissionBlocked: 'Bluetooth 権限がブロックされています。サイト設定または OS の Bluetooth 権限を確認してください。',
      bleDiagAdapterOff: 'Bluetooth アダプタが見つからないか電源がオフです。オンにして再試行してください。',
      bleDiagLinuxHint: 'Linux 版 Chrome では chrome://flags/#enable-web-bluetooth の有効化が必要な場合があります。',
      bleDiagBrave: 'Brave はプライバシー保護のため Web Bluetooth を既定で無効にしています。Chrome または Edge をお使いください。',
      bleDiagFirefox: 'Firefox は Web Bluetooth API に未対応です。Chrome または Edge をご利用ください。',
      bleDiagSafari: 'Safari は Web Bluetooth API に未対応です。Chrome または Edge をご利用ください。',
      bleDiagIOS: 'iOS/iPadOS では Web Bluetooth が制限されています。Android または PC の Chrome をご利用ください。',
      bleDiagIframe: 'iframe 内では Bluetooth が制限される場合があります。新しいタブで直接開いてください。',
      bleDiagInsecure: 'Web Bluetooth には HTTPS または localhost が必要です。',
      bleGattConnected: 'GATT 接続済み',
      bleGattUartReady: 'BLE UART 送受信対応',
      bleGattAdvertisingOnly: 'BLE アドバタイズで検出',
      emptyRadarHint: 'デバイスがまだありません。「実機 BLE スキャン」を押して周囲の機器を検出してください。',
    },
    devices: {
      title: 'BLE デバイス一覧',
      subtitle: '固有の MAC / UUID で識別し、覚えやすい別名（エイリアス）を設定できます。',
      scanRealBle: '実機 BLE スキャン',
      addManual: '手動追加',
      colDevice: '別名 / 元の名前',
      colAddress: '固有アドレス',
      colStatus: '接続状態',
      colSignal: 'RSSI / 距離',
      colRelay: '中継',
      colActions: '操作',
      aliasEmpty: '別名未設定',
      messageBtn: 'チャット',
      renameBtn: '別名',
      verifyBtn: '鍵',
      removeBtn: '削除',
      emptyState: '保存されたデバイスがありません。BLE スキャンまたは手動追加を行ってください。',
      addModalTitle: 'BLE デバイスを追加',
      deviceNameLabel: 'BLE デバイス名（固有）',
      deviceAliasLabel: '別名（エイリアス）',
      deviceMacLabel: 'MAC アドレス（空欄で自動生成）',
      addConfirm: '保存',
    },
    settings: {
      title: '設定・セキュリティ',
      subtitle: '端末内で完全オフライン動作し、オンライン時に暗号化履歴を Firebase へ同期します。',
      accountSection: 'アカウント・ログイン',
      accountDesc: 'ログインするとデバイス別名や暗号化メッセージ履歴を Firebase へバックアップできます。',
      signInGoogle: 'Google で続行',
      signOut: 'ログアウト',
      signedInAs: 'ログイン中',
      offlineGuest: 'ローカルオフラインモード（未ログイン）',
      emailVerified: 'メール確認済み',
      emailNotVerified: 'メール未確認 — 同期には確認が必要です',
      resendVerification: '確認メールを再送',
      tabGoogle: 'Google',
      tabEmail: 'メール',
      tabPhone: '電話番号',
      tabApple: 'Apple',
      emailLabel: 'メールアドレス',
      passwordLabel: 'パスワード（6文字以上）',
      signInBtn: 'ログイン',
      registerBtn: '新規登録',
      phoneLabel: '電話番号 (例: +819012345678)',
      phoneGuide: '電話番号認証を利用するには Firebase Console → Authentication → Sign-in method で Phone と reCAPTCHA を有効にしてください。',
      appleGuide: 'Apple ログインを利用するには Firebase Console → Authentication → Sign-in method で Apple プロバイダを有効にしてください。',
      emailGuide: '無効エラーが出る場合は Firebase Console → Authentication → Sign-in method で Email/Password を有効にしてください。',
      providerConsoleHint: 'Google ログインは設定済みです。その他の方式は Firebase Console から有効化できます。',
      syncSection: 'クラウド同期 (Firebase)',
      syncDesc: 'Firestore には AES-256-GCM 暗号文のみ保存され、平文は端末外に出ません。',
      offlineOnlyLabel: '完全オフラインモード',
      offlineOnlyHint: 'すべての通信を停止し、この端末のみに保存します。',
      autoSyncLabel: 'オンライン時に自動同期',
      autoSyncHint: '接続復帰時に別名と暗号化メッセージを自動同期します。',
      syncNow: '今すぐ同期',
      pullFromCloud: 'クラウドから取得',
      lastSynced: '最終同期',
      neverSynced: '未同期',
      pendingItems: '件の未同期項目',
      signInToSync: '確認済みアカウントでログインすると同期できます。',
      securitySection: 'エンドツーエンド暗号化 (E2EE)',
      securityDesc: 'Web Crypto API の ECDH P-256 鍵ペアと AES-256-GCM で保護されています。',
      fingerprintLabel: '公開鍵フィンガープリント (SHA-256)',
      rotateKeys: '鍵ペアを再生成',
      exportBackup: 'JSON バックアップ書出',
      importBackup: 'バックアップ読込',
      biometricSection: '生体認証ロック & PIN',
      biometricDesc: 'Face ID / Touch ID / Windows Hello (WebAuthn) または 6桁 PIN で履歴を保護します。',
      biometricAvailable: 'WebAuthn 生体認証が利用可能です。',
      biometricUnavailable: 'この環境では生体認証が制限されています。SHA-256 ハッシュ化 6桁 PIN をご利用ください。',
      enableWebAuthn: '生体認証を登録',
      setPinLabel: 'バックアップ PIN（6桁）',
      pinPlaceholder: '6桁の数字を入力',
      savePin: '保存してロック有効化',
      lockNow: '今すぐロック',
      disableLock: 'ロックを無効化',
      autoLockLabel: 'タブ切替時に自動ロック',
      autoLockHint: 'アプリに戻るたび再認証を求めます。',
      notifySection: 'リアルタイム通知',
      notifyDesc: '新しい BLE/メッシュ着信や圏外デバイスの再接続時に通知します。',
      pushLabel: 'ブラウザ通知',
      pushHint: 'バックグラウンド時にも通知を表示します。',
      requestPush: '通知を許可',
      pushGranted: '許可済み',
      pushDenied: 'ブロック中',
      soundLabel: '着信チャイム',
      soundHint: 'Web Audio API で控えめな通知音を再生します。',
      testNotify: 'テスト通知',
      appearanceSection: '外観・言語',
      themeLabel: 'カラーモード',
      themeLight: 'ライト',
      themeDark: 'ダーク',
      themeSystem: 'システム',
      languageLabel: '表示言語',
      nodeSection: 'このデバイスの識別情報',
      displayNameLabel: '表示名',
      bleNameLabel: 'BLE 公開名',
      bleAddressLabel: 'ローカル MAC アドレス',
      meshRelayLabel: 'メッシュ中継に参加',
      meshRelayHint: '周囲のノードの暗号化パケットを中継します。',
      saveNode: '保存',
      copied: 'コピーしました',
      rulesNote: 'セキュリティ案内: 広く公開する前に firestore.rules を確認してください。',
    },
    safetyModal: {
      title: 'エンドツーエンド暗号化の検証',
      subtitle: '対面時に以下の24文字の安全番号を比較し、中間者攻撃がないことを確認してください。',
      yourFingerprint: '自分の鍵',
      peerFingerprint: '相手の鍵',
      combinedCode: 'セッション安全番号 (SHA-256)',
      markVerified: '検証済みにする',
      verifiedDone: '検証済み',
      close: '閉じる',
      algorithm: 'ECDH P-256 · AES-256-GCM · メッセージ毎に96-bit乱数IV',
    },
    lockScreen: {
      title: 'Sóng はロック中です',
      subtitle: '暗号化された Bluetooth メッシュ履歴を開くには認証してください。',
      unlockBiometric: '生体認証で解除',
      usePin: 'または 6桁 PIN を入力',
      enterPin: '6桁 PIN を入力',
      wrongPin: 'PIN が正しくありません。',
      biometricFailed: '生体認証に失敗しました。PIN をご利用ください。',
      clear: 'クリア',
    },
    toasts: {
      aliasSaved: '別名を保存しました',
      msgQueued: '圏外のためオフライン送信待ちに保存しました',
      queueFlushed: '待機中メッセージを自動送信しました',
      syncComplete: '暗号化データを Firebase に同期しました',
      syncFailed: '同期に失敗しました',
      pullComplete: 'Firebase からデータを取得しました',
      keyRotated: '新しい ECDH P-256 鍵ペアを生成しました',
      backupExported: 'バックアップを書き出しました',
      backupImported: 'バックアップを復元しました',
      backupInvalid: '無効なバックアップファイルです',
      pinSaved: 'PIN を保存しロックを有効にしました',
      biometricEnabled: '生体認証を登録しました',
      biometricError: 'この環境では生体認証を登録できません。6桁 PIN をご利用ください',
      lockDisabled: 'ロックを無効にしました',
      newPeerTab: '別タブのライブノードを検出しました',
      newMessage: '新着メッセージ',
      broadcastSent: 'メッシュ全体へブロードキャスト送信しました',
      nodeSaved: 'デバイス情報を更新しました',
      deviceAdded: 'デバイスを追加しました',
      deviceRemoved: 'デバイスを削除しました',
      verificationSent: '確認メールを送信しました',
      offlineCannotSync: 'オフラインモード中または未接続です',
      testNotificationTitle: 'Sóng · テスト通知',
      testNotificationBody: 'リアルタイム通知は正常に動作しています。',
    },
  },
};
