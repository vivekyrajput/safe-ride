#ifndef SAFE_RIDE_CONFIG_H
#define SAFE_RIDE_CONFIG_H

// ============================================================================
// SAFE-RIDE Hardware Configuration
// Hardware: ESP32 + NEO-6M GPS + Active Buzzer + 2 Buttons + 2 LEDs (Green & Red)
// MPU6050: Hardcoded dynamic IMU profile when physical sensor is absent
// ============================================================================

// --- MPU6050 Mode -----------------------------------------------------------
// true  = Physical MPU6050 is not attached; uses hardcoded dynamic IMU values
// false = Physical MPU6050 attached to SDA (GPIO 21) & SCL (GPIO 22)
#define USE_MOCK_MPU true

// Disabled by default so crash triggers right on cue when you press the
// ESP32 onboard BOOT button (GPIO 0) or click Trigger Crash on the Dashboard.
#define AUTO_SIMULATE_ACCIDENT false
#define AUTO_SIMULATE_DELAY_MS 20000UL

// --- Hardware Pin Definitions (ESP32) ---------------------------------------
#define PIN_MPU_SDA 21
#define PIN_MPU_SCL 22

#define PIN_GPS_RX2 16  // Connect to NEO-6M TX
#define PIN_GPS_TX2 17  // Connect to NEO-6M RX
#define GPS_BAUD_RATE 9600

#define PIN_BUZZER 25     // Active Buzzer (+) -> GPIO 25, (-) -> GND
#define PIN_LED_GREEN 26  // Green LED (+) -> 220/330ohm Resistor -> GPIO 26, (-) -> GND
#define PIN_LED_RED 33    // Red LED   (+) -> 220/330ohm Resistor -> GPIO 33, (-) -> GND

#define PIN_BTN_CANCEL 27 // Button 1 (CANCEL): GPIO 27 <-> GND (internal INPUT_PULLUP)
#define PIN_BTN_SOS 14    // Button 2 (SOS):    GPIO 14 <-> GND (internal INPUT_PULLUP)
#define PIN_BTN_BOOT 0    // Onboard ESP32 BOOT button: triggers crash on cue during demo

// --- Wi-Fi & Backend Server Settings ----------------------------------------
// Update WIFI_SSID, WIFI_PASSWORD, and DASHBOARD_BASE_URL with your PC's LAN IP
#define WIFI_SSID "YOUR_WIFI_SSID"
#define WIFI_PASSWORD "YOUR_WIFI_PASSWORD"
#define DASHBOARD_BASE_URL "http://192.168.0.137:5050"

// Intervals (milliseconds)
#define SENSOR_SAMPLE_INTERVAL_MS 100UL
#define TELEMETRY_INTERVAL_MS 500UL
#define WIFI_RECONNECT_INTERVAL_MS 10000UL
#define OFFLINE_SYNC_INTERVAL_MS 5000UL

// --- Real GPS Settings (NEO-6M) ---------------------------------------------
// false = 100% real NEO-6M GPS coordinates only (no fake indoor coordinates)
#define USE_GPS_FALLBACK_WHEN_NO_FIX false
#define FALLBACK_LATITUDE 0.0
#define FALLBACK_LONGITUDE 0.0

// --- Accident Detection & Verification Thresholds ---------------------------
#define ACCEL_IMPACT_THRESHOLD_G 2.6f
#define GYRO_ROTATION_THRESHOLD_DPS 150.0f

#define VERIFICATION_WINDOW_MS 1200UL
#define VERIFICATION_MIN_ACCEL_HITS 3
#define VERIFICATION_MIN_GYRO_HITS 3

// Stage 4: Countdown before sending emergency alert
#define COUNTDOWN_DURATION_MS 10000UL

// Button timing
#define BUTTON_DEBOUNCE_MS 50UL
#define RESET_HOLD_MS 2000UL

// Digital Black Box storage path on LittleFS
#define BLACKBOX_FILE_PATH "/blackbox.jsonl"
#define BLACKBOX_MAX_RECORDS 50

#endif  // SAFE_RIDE_CONFIG_H
