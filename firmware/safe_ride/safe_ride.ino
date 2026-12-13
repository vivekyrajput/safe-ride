#include <Arduino.h>
#include <HTTPClient.h>
#include <WiFi.h>
#include <WiFiClientSecure.h>
#include <time.h>

#include "accident_detector.h"
#include "blackbox.h"
#include "config.h"
#include "gps_provider.h"
#include "mpu_provider.h"

// ----------------------------------------------------------------------------
// Core SAFE-RIDE Modules
// ----------------------------------------------------------------------------
MpuProvider mpu;
GpsProvider gps;
AccidentDetector detector;
DigitalBlackBox blackbox;

MpuReading latestMpu{};
bool wifiConnected = false;
bool autoDemoTriggered = false;
bool greenLedOn = false;
bool redLedOn = false;
bool buzzerOn = false;

uint32_t lastSampleMs = 0;
uint32_t lastTelemetryMs = 0;
uint32_t lastWifiAttemptMs = 0;
uint32_t lastSyncAttemptMs = 0;

// Debounced button states
struct DebouncedButton {
    uint8_t pin;
    bool lastStableState;
    bool lastRawState;
    uint32_t lastChangeMs;
    uint32_t pressedSinceMs;
    bool longPressHandled;
};

DebouncedButton btnCancel = {PIN_BTN_CANCEL, HIGH, HIGH, 0, 0, false};
DebouncedButton btnSos = {PIN_BTN_SOS, HIGH, HIGH, 0, 0, false};
DebouncedButton btnBoot = {PIN_BTN_BOOT, HIGH, HIGH, 0, 0, false};

// ----------------------------------------------------------------------------
// Helper Functions
// ----------------------------------------------------------------------------

void formatTimestamp(const GpsLocation& loc, uint32_t nowMs, char* out, size_t outSize) {
    struct tm timeinfo;
    if (wifiConnected && getLocalTime(&timeinfo, 5)) {
        snprintf(out, outSize, "%04d-%02d-%02d %02d:%02d:%02d",
                 timeinfo.tm_year + 1900, timeinfo.tm_mon + 1, timeinfo.tm_mday,
                 timeinfo.tm_hour, timeinfo.tm_min, timeinfo.tm_sec);
        return;
    }
    if (loc.hasFix && strcmp(loc.utcTime, "NO_FIX") != 0 && strcmp(loc.utcTime, "FALLBACK") != 0) {
        snprintf(out, outSize, "UTC %s", loc.utcTime);
        return;
    }
    snprintf(out, outSize, "UPTIME+%lus", (unsigned long)(nowMs / 1000UL));
}

bool postJsonToDashboard(const char* path, const char* jsonPayload, String* responseOut = nullptr) {
    if (!wifiConnected || WiFi.status() != WL_CONNECTED) {
        return false;
    }

    HTTPClient http;
    String url = String(DASHBOARD_BASE_URL) + String(path);
    http.setTimeout(4000);

    bool begun = false;
    WiFiClientSecure secureClient;
    if (url.startsWith("https://")) {
        secureClient.setInsecure();
        begun = http.begin(secureClient, url);
    } else {
        begun = http.begin(url);
    }
    if (!begun) {
        return false;
    }

    http.addHeader("Content-Type", "application/json");
    int code = http.POST(reinterpret_cast<uint8_t*>(const_cast<char*>(jsonPayload)),
                         strlen(jsonPayload));
    if (code > 0 && responseOut != nullptr) {
        *responseOut = http.getString();
    }
    http.end();
    return (code >= 200 && code < 300);
}

bool syncBlackBoxRecord(const BlackBoxRecord& rec) {
    char json[384];
    DigitalBlackBox::toJson(rec, json, sizeof(json));
    return postJsonToDashboard("/api/alert", json);
}

void logAndSendEvent(const char* alertStatus, float peakAccelG, float peakGyroDps, uint32_t nowMs) {
    GpsLocation loc = gps.currentLocation(nowMs);
    char ts[32];
    formatTimestamp(loc, nowMs, ts, sizeof(ts));

    // Reserve next ID by recording first, or try HTTP with constructed JSON
    // Here we record locally first as unsynced, then immediately attempt sync if online
    // so Digital Black Box guarantees zero data loss even if HTTP fails.
    uint32_t eventId = blackbox.recordEvent(
        ts,
        nowMs,
        loc.latitude,
        loc.longitude,
        loc.hasFix,
        loc.isFallback,
        peakAccelG,
        peakGyroDps,
        alertStatus,
        wifiConnected,
        mpu.isMockMode(),
        false);

    Serial.printf("[BLACKBOX] Recorded event #%lu | status=%s | lat=%.6f lon=%.6f (%s) | peakA=%.2fg peakG=%.1fdps\n",
                  (unsigned long)eventId,
                  alertStatus,
                  loc.latitude,
                  loc.longitude,
                  loc.hasFix ? "GPS_FIX" : (loc.isFallback ? "FALLBACK" : "NO_FIX"),
                  peakAccelG,
                  peakGyroDps);

    if (wifiConnected) {
        int synced = blackbox.flushUnsynced(syncBlackBoxRecord);
        if (synced > 0) {
            Serial.printf("[WIFI] Synced %d record(s) to IoT Dashboard.\n", synced);
        }
    } else {
        Serial.println("[OFFLINE] Wi-Fi unavailable; event stored in Digital Black Box for later sync.");
    }
}

void handleDetectorEvent(DetectorEvent ev, uint32_t nowMs) {
    switch (ev) {
        case DETECTOR_EVENT_VERIFICATION_REJECTED:
            Serial.printf("[VERIFY] False alarm rejected (peakA=%.2fg, peakG=%.1fdps). Returning to MONITORING.\n",
                          detector.peakAccelG(), detector.peakGyroDps());
            logAndSendEvent("FALSE_ALARM_REJECTED", detector.peakAccelG(), detector.peakGyroDps(), nowMs);
            break;

        case DETECTOR_EVENT_COUNTDOWN_STARTED:
            Serial.printf("[ALERT] Accident verified! Countdown started (%lus). Press CANCEL (GPIO %d) to abort.\n",
                          (unsigned long)(COUNTDOWN_DURATION_MS / 1000UL), PIN_BTN_CANCEL);
            break;

        case DETECTOR_EVENT_ALERT_CANCELLED:
            Serial.println("[CANCEL] Alert cancelled by user. Returning to MONITORING.");
            logAndSendEvent("CANCELLED", detector.peakAccelG(), detector.peakGyroDps(), nowMs);
            break;

        case DETECTOR_EVENT_ALERT_TRIGGERED:
            Serial.println("[EMERGENCY] Countdown expired! Triggering accident alert...");
            logAndSendEvent("ALERT_SENT", detector.peakAccelG(), detector.peakGyroDps(), nowMs);
            break;

        case DETECTOR_EVENT_SOS_TRIGGERED:
            Serial.println("[SOS] Manual SOS pressed! Immediate emergency alert triggered.");
            logAndSendEvent("SOS_MANUAL", latestMpu.accelMag, latestMpu.gyroMag, nowMs);
            break;

        case DETECTOR_EVENT_NONE:
        default:
            break;
    }
}

void updateWifi(uint32_t nowMs) {
    bool currentlyConnected = (WiFi.status() == WL_CONNECTED);
    if (currentlyConnected && !wifiConnected) {
        wifiConnected = true;
        Serial.printf("[WIFI] Connected! IP: %s\n", WiFi.localIP().toString().c_str());
        configTime(19800, 0, "pool.ntp.org", "time.nist.gov");
    } else if (!currentlyConnected && wifiConnected) {
        wifiConnected = false;
        Serial.println("[WIFI] Disconnected -> OFFLINE mode active.");
    }

    if (!currentlyConnected && (nowMs - lastWifiAttemptMs >= WIFI_RECONNECT_INTERVAL_MS)) {
        lastWifiAttemptMs = nowMs;
        if (strcmp(WIFI_SSID, "YOUR_WIFI_SSID") != 0) {
            WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
        }
    }

    if (wifiConnected && blackbox.pendingSyncCount() > 0 &&
        (nowMs - lastSyncAttemptMs >= OFFLINE_SYNC_INTERVAL_MS)) {
        lastSyncAttemptMs = nowMs;
        int synced = blackbox.flushUnsynced(syncBlackBoxRecord);
        if (synced > 0) {
            Serial.printf("[SYNC] Flushed %d offline Black Box record(s) to dashboard.\n", synced);
        }
    }
}

float extractJsonFloat(const String& json, const char* key, float fallbackVal) {
    String pattern = String("\"") + key + "\":";
    int idx = json.indexOf(pattern);
    if (idx < 0) return fallbackVal;
    int start = idx + pattern.length();
    return json.substring(start).toFloat();
}

void applyRemoteCommandIfPresent(const String& resp, uint32_t nowMs) {
    if (resp.length() == 0) return;

    if (resp.indexOf("\"command\":\"set_mpu\"") >= 0) {
        float ax = extractJsonFloat(resp, "ax", 0.0f);
        float ay = extractJsonFloat(resp, "ay", 0.0f);
        float az = extractJsonFloat(resp, "az", 1.0f);
        float gx = extractJsonFloat(resp, "gx", 0.0f);
        float gy = extractJsonFloat(resp, "gy", 0.0f);
        float gz = extractJsonFloat(resp, "gz", 0.0f);
        uint16_t holdFrames = static_cast<uint16_t>(extractJsonFloat(resp, "hold_frames", 15));
        Serial.printf("[REMOTE MPU] Custom IMU: ax=%.2f ay=%.2f az=%.2f | gx=%.1f gy=%.1f gz=%.1f (frames=%u)\n",
                      ax, ay, az, gx, gy, gz, holdFrames);
        mpu.setCustomMockReading(ax, ay, az, gx, gy, gz, holdFrames);
    } else if (resp.indexOf("\"command\":\"normal\"") >= 0) {
        Serial.println("[REMOTE MPU] Cleared to NORMAL driving profile.");
        mpu.clearCustomMockReading();
    } else if (resp.indexOf("\"command\":\"impact\"") >= 0) {
        Serial.println("[REMOTE MPU] Triggered ACCIDENT_IMPACT profile.");
        mpu.triggerMockScenario(MOCK_ACCIDENT_IMPACT);
    } else if (resp.indexOf("\"command\":\"pothole\"") >= 0) {
        Serial.println("[REMOTE MPU] Triggered POTHOLE profile.");
        mpu.triggerMockScenario(MOCK_POTHOLE);
    } else if (resp.indexOf("\"command\":\"brake\"") >= 0) {
        Serial.println("[REMOTE MPU] Triggered HARD_BRAKE profile.");
        mpu.triggerMockScenario(MOCK_HARD_BRAKE);
    } else if (resp.indexOf("\"command\":\"sos\"") >= 0) {
        Serial.println("[REMOTE] Dashboard requested SOS.");
        handleDetectorEvent(detector.pressSos(nowMs), nowMs);
    } else if (resp.indexOf("\"command\":\"cancel\"") >= 0) {
        Serial.println("[REMOTE] Dashboard requested CANCEL.");
        handleDetectorEvent(detector.pressCancel(nowMs), nowMs);
    } else if (resp.indexOf("\"command\":\"reset\"") >= 0) {
        Serial.println("[REMOTE] Dashboard requested RESET.");
        mpu.clearCustomMockReading();
        detector.resetToMonitoring();
    }
}

void sendTelemetry(uint32_t nowMs) {
    if (!wifiConnected) return;

    GpsLocation loc = gps.currentLocation(nowMs);
    char ts[32];
    formatTimestamp(loc, nowMs, ts, sizeof(ts));

    char payload[580];
    snprintf(payload, sizeof(payload),
             "{\"device_id\":\"SAFE-RIDE-ESP32\","
             "\"state\":\"%s\","
             "\"uptime_ms\":%lu,"
             "\"timestamp\":\"%s\","
             "\"mpu_mode\":\"MPU6050\","
             "\"accel_g\":%.2f,\"gyro_dps\":%.1f,"
             "\"ax\":%.2f,\"ay\":%.2f,\"az\":%.2f,"
             "\"gx\":%.1f,\"gy\":%.1f,\"gz\":%.1f,"
             "\"peak_accel_g\":%.2f,\"peak_gyro_dps\":%.1f,"
             "\"countdown_ms\":%lu,"
             "\"latitude\":%.6f,\"longitude\":%.6f,"
             "\"gps_fix\":%s,\"gps_fallback\":%s,"
             "\"green_led\":%s,\"red_led\":%s,\"buzzer_on\":%s,"
             "\"wifi_online\":true,"
             "\"blackbox_total\":%d,\"blackbox_pending\":%d}",
             detector.stateName(wifiConnected),
             (unsigned long)nowMs,
             ts,
             latestMpu.accelMag,
             latestMpu.gyroMag,
             latestMpu.ax, latestMpu.ay, latestMpu.az,
             latestMpu.gx, latestMpu.gy, latestMpu.gz,
             detector.peakAccelG(),
             detector.peakGyroDps(),
             (unsigned long)detector.countdownRemainingMs(nowMs),
             loc.latitude,
             loc.longitude,
             loc.hasFix ? "true" : "false",
             loc.isFallback ? "true" : "false",
             greenLedOn ? "true" : "false",
             redLedOn ? "true" : "false",
             buzzerOn ? "true" : "false",
             blackbox.totalCount(),
             blackbox.pendingSyncCount());

    String resp;
    if (postJsonToDashboard("/api/telemetry", payload, &resp)) {
        applyRemoteCommandIfPresent(resp, nowMs);
    }
}

// Returns true on debounced falling edge (button just pressed).
bool pollButtonEdge(DebouncedButton& btn, uint32_t nowMs, bool& longPressFired) {
    longPressFired = false;
    bool raw = digitalRead(btn.pin);
    if (raw != btn.lastRawState) {
        btn.lastChangeMs = nowMs;
        btn.lastRawState = raw;
    }

    bool fallingEdge = false;
    if ((nowMs - btn.lastChangeMs) >= BUTTON_DEBOUNCE_MS) {
        if (raw != btn.lastStableState) {
            btn.lastStableState = raw;
            if (raw == LOW) {
                btn.pressedSinceMs = nowMs;
                btn.longPressHandled = false;
                fallingEdge = true;
            }
        } else if (raw == LOW && !btn.longPressHandled &&
                   (nowMs - btn.pressedSinceMs >= RESET_HOLD_MS)) {
            btn.longPressHandled = true;
            longPressFired = true;
        }
    }
    return fallingEdge;
}

void updateOutputs(uint32_t nowMs) {
    DeviceState st = detector.state();

    if (st == STATE_MONITORING) {
        buzzerOn = false;
        redLedOn = false;
        if (wifiConnected) {
            // MONITORING: Green LED steady ON, Red LED OFF
            greenLedOn = true;
        } else {
            // OFFLINE: Green LED slow blink (1s period), Red LED OFF
            greenLedOn = ((nowMs / 1000UL) % 2 == 0);
        }
    } else if (st == STATE_SUSPECTED) {
        // SUSPECTED: Green OFF, Red fast blink, short verification chirp
        greenLedOn = false;
        redLedOn = ((nowMs / 120UL) % 2 == 0);
        buzzerOn = ((nowMs % 300UL) < 100UL);
    } else if (st == STATE_COUNTDOWN) {
        // COUNTDOWN: Green OFF, Red LED blinking, Active Buzzer beeping
        greenLedOn = false;
        redLedOn = ((nowMs / 250UL) % 2 == 0);
        buzzerOn = ((nowMs / 250UL) % 2 == 0);
    } else if (st == STATE_ALERT_SENT) {
        // ALERT SENT: Green OFF, Red LED steady ON, Long 4s alarm tone
        greenLedOn = false;
        redLedOn = true;
        buzzerOn = (nowMs - detector.alertEnteredMs()) < 4000UL;
    }

    digitalWrite(PIN_BUZZER, buzzerOn ? HIGH : LOW);
    digitalWrite(PIN_LED_GREEN, greenLedOn ? HIGH : LOW);
    digitalWrite(PIN_LED_RED, redLedOn ? HIGH : LOW);
}

void printStatus(uint32_t nowMs) {
    GpsLocation loc = gps.currentLocation(nowMs);
    Serial.println("---------- SAFE-RIDE STATUS ----------");
    Serial.printf("State        : %s\n", detector.stateName(wifiConnected));
    Serial.printf("MPU Mode     : %s (scenario=%s)\n",
                  mpu.isMockMode() ? "HARDCODED_MOCK" : "REAL_MPU6050",
                  mpu.activeScenarioName());
    Serial.printf("MPU Reading  : Accel=%.2fg (ax=%.2f ay=%.2f az=%.2f) | Gyro=%.1f dps\n",
                  latestMpu.accelMag, latestMpu.ax, latestMpu.ay, latestMpu.az, latestMpu.gyroMag);
    Serial.printf("GPS Location : %.6f, %.6f (%s)\n",
                  loc.latitude, loc.longitude,
                  loc.hasFix ? "LIVE_FIX" : (loc.isFallback ? "INDOOR_FALLBACK" : "NO_FIX"));
    Serial.printf("Wi-Fi        : %s\n", wifiConnected ? "ONLINE" : "OFFLINE");
    Serial.printf("Black Box    : %d total, %d pending sync\n",
                  blackbox.totalCount(), blackbox.pendingSyncCount());
    Serial.println("--------------------------------------");
}

void printSerialHelp() {
    Serial.println("\nSAFE-RIDE Serial Commands:");
    Serial.println("  impact   -> Inject hardcoded ACCIDENT_IMPACT sequence");
    Serial.println("  pothole  -> Inject hardcoded POTHOLE sequence (false-alarm test)");
    Serial.println("  brake    -> Inject hardcoded HARD_BRAKE sequence (false-alarm test)");
    Serial.println("  sos      -> Trigger manual SOS alert");
    Serial.println("  cancel   -> Press CANCEL button");
    Serial.println("  reset    -> Reset ALERT_SENT back to MONITORING");
    Serial.println("  status   -> Show current system status");
    Serial.println("  blackbox -> Dump all Digital Black Box records");
    Serial.println("  clear    -> Clear Digital Black Box records");
    Serial.println("  help     -> Show this help\n");
}

void handleSerialCommands(uint32_t nowMs) {
    if (!Serial.available()) return;
    String cmd = Serial.readStringUntil('\n');
    cmd.trim();
    cmd.toLowerCase();
    if (cmd.length() == 0) return;

    if (cmd == "impact") {
        Serial.println("[SIM] Injecting hardcoded ACCIDENT_IMPACT MPU6050 sequence...");
        mpu.triggerMockScenario(MOCK_ACCIDENT_IMPACT);
    } else if (cmd == "pothole") {
        Serial.println("[SIM] Injecting hardcoded POTHOLE MPU6050 sequence...");
        mpu.triggerMockScenario(MOCK_POTHOLE);
    } else if (cmd == "brake") {
        Serial.println("[SIM] Injecting hardcoded HARD_BRAKE MPU6050 sequence...");
        mpu.triggerMockScenario(MOCK_HARD_BRAKE);
    } else if (cmd == "sos") {
        handleDetectorEvent(detector.pressSos(nowMs), nowMs);
    } else if (cmd == "cancel") {
        handleDetectorEvent(detector.pressCancel(nowMs), nowMs);
    } else if (cmd == "reset") {
        detector.resetToMonitoring();
        Serial.println("[SYS] Reset to MONITORING.");
    } else if (cmd == "status") {
        printStatus(nowMs);
    } else if (cmd == "blackbox") {
        blackbox.dumpToSerial();
    } else if (cmd == "clear") {
        blackbox.clear();
        Serial.println("[BLACKBOX] Cleared.");
    } else if (cmd == "help") {
        printSerialHelp();
    } else {
        Serial.printf("Unknown command '%s'. Type 'help'.\n", cmd.c_str());
    }
}

// ----------------------------------------------------------------------------
// Arduino Setup & Loop
// ----------------------------------------------------------------------------

void setup() {
    Serial.begin(115200);
    delay(300);

    Serial.println("\n==========================================");
    Serial.println("   SAFE-RIDE Smart Accident System");
    Serial.println("==========================================");

    pinMode(PIN_BUZZER, OUTPUT);
    pinMode(PIN_LED_GREEN, OUTPUT);
    pinMode(PIN_LED_RED, OUTPUT);
    digitalWrite(PIN_BUZZER, LOW);
    digitalWrite(PIN_LED_GREEN, LOW);
    digitalWrite(PIN_LED_RED, LOW);

    pinMode(PIN_BTN_CANCEL, INPUT_PULLUP);
    pinMode(PIN_BTN_SOS, INPUT_PULLUP);
    pinMode(PIN_BTN_BOOT, INPUT_PULLUP);

    if (!mpu.begin()) {
        Serial.println("[ERROR] MPU6050 init failed! Check wiring or set USE_MOCK_MPU true.");
    } else {
        Serial.printf("[INIT] MPU Provider ready (%s)\n",
                      mpu.isMockMode() ? "HARDCODED MODE - press BOOT (GPIO 0) or Dashboard to trigger impact" : "REAL I2C MPU6050");
    }

    gps.begin();
    Serial.printf("[INIT] NEO-6M GPS UART2 started on RX=%d TX=%d\n", PIN_GPS_RX2, PIN_GPS_TX2);

    if (blackbox.begin()) {
        Serial.printf("[INIT] Digital Black Box ready (%d stored, %d pending sync)\n",
                      blackbox.totalCount(), blackbox.pendingSyncCount());
    } else {
        Serial.println("[WARN] LittleFS Black Box failed to mount.");
    }

    WiFi.mode(WIFI_STA);
    if (strcmp(WIFI_SSID, "YOUR_WIFI_SSID") != 0) {
        WiFi.begin(WIFI_SSID, WIFI_PASSWORD);
        Serial.printf("[INIT] Connecting to Wi-Fi '%s'...\n", WIFI_SSID);
    } else {
        Serial.println("[INFO] WIFI_SSID not configured in config.h; running in OFFLINE mode.");
    }

    printSerialHelp();
}

void loop() {
    uint32_t nowMs = millis();

    // 1. Poll GPS UART, Serial commands, and Wi-Fi state
    gps.poll(nowMs);
    handleSerialCommands(nowMs);
    updateWifi(nowMs);

    // 2. Poll physical CANCEL, SOS, and onboard BOOT buttons
    bool cancelLongPress = false;
    if (pollButtonEdge(btnCancel, nowMs, cancelLongPress)) {
        handleDetectorEvent(detector.pressCancel(nowMs), nowMs);
    }
    if (cancelLongPress && detector.state() == STATE_ALERT_SENT) {
        detector.resetToMonitoring();
        Serial.println("[CANCEL] Long-press reset: ALERT_SENT -> MONITORING.");
    }

    bool sosLongPress = false;
    if (pollButtonEdge(btnSos, nowMs, sosLongPress)) {
        handleDetectorEvent(detector.pressSos(nowMs), nowMs);
    }

#if USE_MOCK_MPU
    bool bootLongPress = false;
    if (pollButtonEdge(btnBoot, nowMs, bootLongPress)) {
        if (detector.state() == STATE_MONITORING) {
            Serial.println("[BOOT-BTN] Triggering crash impact sequence on cue!");
            mpu.triggerMockScenario(MOCK_ACCIDENT_IMPACT);
        } else {
            Serial.println("[BOOT-BTN] Ignored (device not in MONITORING state).");
        }
    }
#endif

    // 3. Optional one-shot auto demo trigger when MPU is mocked
#if USE_MOCK_MPU && AUTO_SIMULATE_ACCIDENT
    if (!autoDemoTriggered &&
        detector.state() == STATE_MONITORING &&
        nowMs >= AUTO_SIMULATE_DELAY_MS) {
        autoDemoTriggered = true;
        Serial.println("[AUTO-DEMO] Injecting hardcoded ACCIDENT_IMPACT sequence...");
        mpu.triggerMockScenario(MOCK_ACCIDENT_IMPACT);
    }
#endif

    // 4. Sample MPU (real or hardcoded) & run multi-stage detector
    if (nowMs - lastSampleMs >= SENSOR_SAMPLE_INTERVAL_MS) {
        lastSampleMs = nowMs;
        mpu.read(latestMpu);
        DetectorEvent ev = detector.update(latestMpu, nowMs);
        if (ev != DETECTOR_EVENT_NONE) {
            handleDetectorEvent(ev, nowMs);
        }
    }

    // 5. Update Buzzer and LED for current state
    updateOutputs(nowMs);

    // 6. Send periodic telemetry to IoT Dashboard
    if (nowMs - lastTelemetryMs >= TELEMETRY_INTERVAL_MS) {
        lastTelemetryMs = nowMs;
        sendTelemetry(nowMs);
    }
}
