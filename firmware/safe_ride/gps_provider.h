#ifndef SAFE_RIDE_GPS_PROVIDER_H
#define SAFE_RIDE_GPS_PROVIDER_H

#include <stdint.h>

struct GpsLocation {
    double latitude;
    double longitude;
    bool hasFix;          // True when live NEO-6M fix was received recently
    bool isFallback;      // True when fallback coordinates are used indoors
    char utcTime[12];     // HH:MM:SS from NMEA when available, or "NO_FIX"
    uint32_t lastFixMs;
};

class GpsProvider {
public:
    GpsProvider();

    void begin();
    void poll(uint32_t nowMs);

    // Parses one NMEA character (useful both for Serial2 and unit tests).
    bool feedChar(char c, uint32_t nowMs);

    // Returns live GPS coordinates if valid, or fallback coordinates if enabled.
    GpsLocation currentLocation(uint32_t nowMs) const;

private:
    char lineBuf_[128];
    uint8_t lineLen_;

    double lastLat_;
    double lastLon_;
    bool hasFix_;
    uint32_t lastFixMs_;
    char utcTime_[12];

    bool parseNmeaSentence(const char* sentence, uint32_t nowMs);
    static double nmeaCoordToDecimal(const char* coord, char hemi);
};

#endif  // SAFE_RIDE_GPS_PROVIDER_H
