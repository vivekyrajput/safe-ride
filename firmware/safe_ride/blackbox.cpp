#include "blackbox.h"
#include "config.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef ARDUINO
#include <Arduino.h>
#include <FS.h>
#include <LittleFS.h>
#endif

namespace {

#ifdef ARDUINO
bool serializeLine(const BlackBoxRecord& rec, char* out, size_t outSize) {
    int n = snprintf(out, outSize,
                     "%lu|%lu|%s|%.6f|%.6f|%d|%d|%.2f|%.2f|%s|%s|%s|%d\n",
                     (unsigned long)rec.id,
                     (unsigned long)rec.uptimeMs,
                     rec.timestamp,
                     rec.latitude,
                     rec.longitude,
                     rec.gpsFix ? 1 : 0,
                     rec.gpsFallback ? 1 : 0,
                     rec.peakAccelG,
                     rec.peakGyroDps,
                     rec.alertStatus,
                     rec.connectivity,
                     rec.mpuMode,
                     rec.synced ? 1 : 0);
    return n > 0 && static_cast<size_t>(n) < outSize;
}

bool deserializeLine(const char* line, BlackBoxRecord& rec) {
    if (!line || line[0] == '\0') return false;
    char buf[256];
    snprintf(buf, sizeof(buf), "%s", line);

    // Strip trailing newline/CR
    size_t len = strlen(buf);
    while (len > 0 && (buf[len - 1] == '\n' || buf[len - 1] == '\r')) {
        buf[--len] = '\0';
    }
    if (len == 0) return false;

    char* fields[13];
    int count = 0;
    fields[count++] = buf;
    for (char* p = buf; *p != '\0' && count < 13; ++p) {
        if (*p == '|') {
            *p = '\0';
            fields[count++] = p + 1;
        }
    }
    if (count != 13) return false;

    memset(&rec, 0, sizeof(rec));
    rec.id = static_cast<uint32_t>(strtoul(fields[0], nullptr, 10));
    rec.uptimeMs = static_cast<uint32_t>(strtoul(fields[1], nullptr, 10));
    snprintf(rec.timestamp, sizeof(rec.timestamp), "%s", fields[2]);
    rec.latitude = atof(fields[3]);
    rec.longitude = atof(fields[4]);
    rec.gpsFix = (atoi(fields[5]) != 0);
    rec.gpsFallback = (atoi(fields[6]) != 0);
    rec.peakAccelG = static_cast<float>(atof(fields[7]));
    rec.peakGyroDps = static_cast<float>(atof(fields[8]));
    snprintf(rec.alertStatus, sizeof(rec.alertStatus), "%s", fields[9]);
    snprintf(rec.connectivity, sizeof(rec.connectivity), "%s", fields[10]);
    snprintf(rec.mpuMode, sizeof(rec.mpuMode), "%s", fields[11]);
    rec.synced = (atoi(fields[12]) != 0);
    return true;
}
#endif

}  // namespace

DigitalBlackBox::DigitalBlackBox()
    : ready_(false), nextId_(1), totalCount_(0), pendingCount_(0) {}

bool DigitalBlackBox::begin() {
#ifdef ARDUINO
    if (!LittleFS.begin(true)) {
        ready_ = false;
        return false;
    }
    ready_ = true;
    recountFromStorage();
    return true;
#else
    ready_ = true;
    return true;
#endif
}

uint32_t DigitalBlackBox::recordEvent(const char* timestamp,
                                      uint32_t uptimeMs,
                                      double latitude,
                                      double longitude,
                                      bool gpsFix,
                                      bool gpsFallback,
                                      float peakAccelG,
                                      float peakGyroDps,
                                      const char* alertStatus,
                                      bool wifiConnected,
                                      bool mpuSimulated,
                                      bool alreadySynced) {
    BlackBoxRecord rec{};
    rec.id = nextId_++;
    rec.uptimeMs = uptimeMs;
    snprintf(rec.timestamp, sizeof(rec.timestamp), "%s", timestamp ? timestamp : "UNKNOWN");
    rec.latitude = latitude;
    rec.longitude = longitude;
    rec.gpsFix = gpsFix;
    rec.gpsFallback = gpsFallback;
    rec.peakAccelG = peakAccelG;
    rec.peakGyroDps = peakGyroDps;
    snprintf(rec.alertStatus, sizeof(rec.alertStatus), "%s", alertStatus ? alertStatus : "EVENT");
    snprintf(rec.connectivity, sizeof(rec.connectivity), "%s", wifiConnected ? "ONLINE" : "OFFLINE");
    snprintf(rec.mpuMode, sizeof(rec.mpuMode), "%s", mpuSimulated ? "MPU6050" : "MPU6050_I2C");
    rec.synced = alreadySynced;

#ifdef ARDUINO
    if (ready_) {
        trimOldestIfNeeded();
        File f = LittleFS.open(BLACKBOX_FILE_PATH, FILE_APPEND);
        if (f) {
            char line[256];
            if (serializeLine(rec, line, sizeof(line))) {
                f.print(line);
                totalCount_++;
                if (!rec.synced) pendingCount_++;
            }
            f.close();
        }
    }
#else
    totalCount_++;
    if (!rec.synced) pendingCount_++;
#endif
    return rec.id;
}

int DigitalBlackBox::flushUnsynced(BlackBoxSyncFn syncFn) {
#ifdef ARDUINO
    if (!ready_ || !syncFn || pendingCount_ == 0) {
        return 0;
    }

    File f = LittleFS.open(BLACKBOX_FILE_PATH, FILE_READ);
    if (!f) {
        return 0;
    }

    BlackBoxRecord records[BLACKBOX_MAX_RECORDS];
    int count = 0;
    while (f.available() && count < BLACKBOX_MAX_RECORDS) {
        String line = f.readStringUntil('\n');
        if (deserializeLine(line.c_str(), records[count])) {
            count++;
        }
    }
    f.close();

    int newlySynced = 0;
    bool changed = false;
    for (int i = 0; i < count; ++i) {
        if (!records[i].synced) {
            if (syncFn(records[i])) {
                records[i].synced = true;
                newlySynced++;
                changed = true;
            } else {
                // Stop on first failure (e.g., Wi-Fi dropped mid-sync)
                break;
            }
        }
    }

    if (changed) {
        File out = LittleFS.open(BLACKBOX_FILE_PATH, FILE_WRITE);
        if (out) {
            for (int i = 0; i < count; ++i) {
                char line[256];
                if (serializeLine(records[i], line, sizeof(line))) {
                    out.print(line);
                }
            }
            out.close();
        }
        recountFromStorage();
    }

    return newlySynced;
#else
    (void)syncFn;
    return 0;
#endif
}

int DigitalBlackBox::pendingSyncCount() const {
    return pendingCount_;
}

int DigitalBlackBox::totalCount() const {
    return totalCount_;
}

void DigitalBlackBox::dumpToSerial() const {
#ifdef ARDUINO
    Serial.println("=== DIGITAL BLACK BOX RECORDS ===");
    if (!ready_ || !LittleFS.exists(BLACKBOX_FILE_PATH)) {
        Serial.println("(empty)");
        Serial.println("=================================");
        return;
    }

    File f = LittleFS.open(BLACKBOX_FILE_PATH, FILE_READ);
    if (!f) {
        Serial.println("(failed to open blackbox)");
        return;
    }

    int idx = 0;
    while (f.available()) {
        String line = f.readStringUntil('\n');
        BlackBoxRecord rec{};
        if (deserializeLine(line.c_str(), rec)) {
            char json[384];
            toJson(rec, json, sizeof(json));
            Serial.printf("[%d] %s\n", ++idx, json);
        }
    }
    f.close();
    Serial.printf("Total: %d | Pending offline sync: %d\n", totalCount_, pendingCount_);
    Serial.println("=================================");
#endif
}

void DigitalBlackBox::clear() {
#ifdef ARDUINO
    if (ready_ && LittleFS.exists(BLACKBOX_FILE_PATH)) {
        LittleFS.remove(BLACKBOX_FILE_PATH);
    }
#endif
    nextId_ = 1;
    totalCount_ = 0;
    pendingCount_ = 0;
}

void DigitalBlackBox::toJson(const BlackBoxRecord& rec, char* buf, int bufSize) {
    snprintf(buf, bufSize,
             "{\"event_id\":%lu,\"uptime_ms\":%lu,\"timestamp\":\"%s\","
             "\"latitude\":%.6f,\"longitude\":%.6f,\"gps_fix\":%s,\"gps_fallback\":%s,"
             "\"peak_accel_g\":%.2f,\"peak_gyro_dps\":%.2f,"
             "\"alert_status\":\"%s\",\"connectivity\":\"%s\","
             "\"mpu_mode\":\"%s\",\"synced\":%s}",
             (unsigned long)rec.id,
             (unsigned long)rec.uptimeMs,
             rec.timestamp,
             rec.latitude,
             rec.longitude,
             rec.gpsFix ? "true" : "false",
             rec.gpsFallback ? "true" : "false",
             rec.peakAccelG,
             rec.peakGyroDps,
             rec.alertStatus,
             rec.connectivity,
             rec.mpuMode,
             rec.synced ? "true" : "false");
}

void DigitalBlackBox::recountFromStorage() {
#ifdef ARDUINO
    totalCount_ = 0;
    pendingCount_ = 0;
    uint32_t maxId = 0;

    if (!LittleFS.exists(BLACKBOX_FILE_PATH)) {
        nextId_ = 1;
        return;
    }

    File f = LittleFS.open(BLACKBOX_FILE_PATH, FILE_READ);
    if (!f) return;

    while (f.available()) {
        String line = f.readStringUntil('\n');
        BlackBoxRecord rec{};
        if (deserializeLine(line.c_str(), rec)) {
            totalCount_++;
            if (!rec.synced) pendingCount_++;
            if (rec.id > maxId) maxId = rec.id;
        }
    }
    f.close();
    nextId_ = maxId + 1;
#endif
}

void DigitalBlackBox::trimOldestIfNeeded() {
#ifdef ARDUINO
    if (totalCount_ < BLACKBOX_MAX_RECORDS || !LittleFS.exists(BLACKBOX_FILE_PATH)) {
        return;
    }

    File f = LittleFS.open(BLACKBOX_FILE_PATH, FILE_READ);
    if (!f) return;

    BlackBoxRecord records[BLACKBOX_MAX_RECORDS];
    int count = 0;
    while (f.available() && count < BLACKBOX_MAX_RECORDS) {
        String line = f.readStringUntil('\n');
        if (deserializeLine(line.c_str(), records[count])) {
            count++;
        }
    }
    f.close();

    if (count < BLACKBOX_MAX_RECORDS) return;

    // Drop oldest record (index 0) to keep file bounded
    File out = LittleFS.open(BLACKBOX_FILE_PATH, FILE_WRITE);
    if (out) {
        for (int i = 1; i < count; ++i) {
            char line[256];
            if (serializeLine(records[i], line, sizeof(line))) {
                out.print(line);
            }
        }
        out.close();
    }
    recountFromStorage();
#endif
}
