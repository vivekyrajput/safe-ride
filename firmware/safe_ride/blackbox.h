#ifndef SAFE_RIDE_BLACKBOX_H
#define SAFE_RIDE_BLACKBOX_H

#include <stdint.h>

struct BlackBoxRecord {
    uint32_t id;
    uint32_t uptimeMs;
    char timestamp[32];
    double latitude;
    double longitude;
    bool gpsFix;
    bool gpsFallback;
    float peakAccelG;
    float peakGyroDps;
    char alertStatus[24];
    char connectivity[12];
    char mpuMode[20];
    bool synced;
};

// Callback type used to transmit a stored record to the IoT dashboard.
// Returns true if server acknowledged receipt.
typedef bool (*BlackBoxSyncFn)(const BlackBoxRecord& record);

class DigitalBlackBox {
public:
    DigitalBlackBox();

    bool begin();

    // Appends a new event record to local non-volatile LittleFS storage.
    uint32_t recordEvent(const char* timestamp,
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
                         bool alreadySynced);

    // Flushes unsynced offline records to the dashboard using the provided callback.
    // Returns number of records newly synced.
    int flushUnsynced(BlackBoxSyncFn syncFn);

    int pendingSyncCount() const;
    int totalCount() const;

    void dumpToSerial() const;
    void clear();

    // Formats a record as compact JSON into buf.
    static void toJson(const BlackBoxRecord& rec, char* buf, int bufSize);

private:
    bool ready_;
    uint32_t nextId_;
    int totalCount_;
    int pendingCount_;

    void recountFromStorage();
    void trimOldestIfNeeded();
};

#endif  // SAFE_RIDE_BLACKBOX_H
