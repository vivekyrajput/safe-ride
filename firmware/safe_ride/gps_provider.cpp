#include "gps_provider.h"
#include "config.h"

#include <ctype.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#ifdef ARDUINO
#include <Arduino.h>
#endif

namespace {

constexpr uint32_t kGpsFixStaleMs = 15000UL;

// Splits comma-separated NMEA fields in-place without dynamic memory allocation.
int splitFields(char* str, char* fields[], int maxFields) {
    int count = 0;
    if (!str || maxFields <= 0) return 0;
    fields[count++] = str;
    for (char* p = str; *p != '\0' && count < maxFields; ++p) {
        if (*p == ',') {
            *p = '\0';
            fields[count++] = p + 1;
        } else if (*p == '*') {
            *p = '\0';
            break;
        }
    }
    return count;
}

bool verifyNmeaChecksum(const char* sentence) {
    if (!sentence || sentence[0] != '$') return false;
    const char* star = strchr(sentence, '*');
    if (!star || star[1] == '\0' || star[2] == '\0') {
        // Accept sentences without checksum only if malformed check isn't present
        return star == nullptr;
    }
    uint8_t sum = 0;
    for (const char* p = sentence + 1; p < star; ++p) {
        sum ^= static_cast<uint8_t>(*p);
    }
    char expected[3];
    snprintf(expected, sizeof(expected), "%02X", sum);
    return (toupper(static_cast<unsigned char>(star[1])) == expected[0]) &&
           (toupper(static_cast<unsigned char>(star[2])) == expected[1]);
}

}  // namespace

GpsProvider::GpsProvider()
    : lineLen_(0),
      lastLat_(0.0),
      lastLon_(0.0),
      hasFix_(false),
      lastFixMs_(0) {
    lineBuf_[0] = '\0';
    snprintf(utcTime_, sizeof(utcTime_), "NO_FIX");
}

void GpsProvider::begin() {
#ifdef ARDUINO
    Serial2.begin(GPS_BAUD_RATE, SERIAL_8N1, PIN_GPS_RX2, PIN_GPS_TX2);
#endif
}

void GpsProvider::poll(uint32_t nowMs) {
#ifdef ARDUINO
    while (Serial2.available() > 0) {
        char c = static_cast<char>(Serial2.read());
        feedChar(c, nowMs);
    }
#else
    (void)nowMs;
#endif
}

bool GpsProvider::feedChar(char c, uint32_t nowMs) {
    if (c == '\r') {
        return false;
    }
    if (c == '\n') {
        lineBuf_[lineLen_] = '\0';
        bool updated = false;
        if (lineLen_ > 6) {
            updated = parseNmeaSentence(lineBuf_, nowMs);
        }
        lineLen_ = 0;
        return updated;
    }

    if (c == '$') {
        lineLen_ = 0;
    }

    if (lineLen_ < sizeof(lineBuf_) - 1) {
        lineBuf_[lineLen_++] = c;
    } else {
        // Line overflow; reset until next '$'
        lineLen_ = 0;
    }
    return false;
}

GpsLocation GpsProvider::currentLocation(uint32_t nowMs) const {
    GpsLocation loc{};
    const bool fixFresh = hasFix_ && (nowMs - lastFixMs_ <= kGpsFixStaleMs);
    if (fixFresh) {
        loc.latitude = lastLat_;
        loc.longitude = lastLon_;
        loc.hasFix = true;
        loc.isFallback = false;
        loc.lastFixMs = lastFixMs_;
        snprintf(loc.utcTime, sizeof(loc.utcTime), "%s", utcTime_);
        return loc;
    }

#if USE_GPS_FALLBACK_WHEN_NO_FIX
    loc.latitude = FALLBACK_LATITUDE;
    loc.longitude = FALLBACK_LONGITUDE;
    loc.hasFix = false;
    loc.isFallback = true;
    loc.lastFixMs = lastFixMs_;
    snprintf(loc.utcTime, sizeof(loc.utcTime), "FALLBACK");
#else
    loc.latitude = 0.0;
    loc.longitude = 0.0;
    loc.hasFix = false;
    loc.isFallback = false;
    loc.lastFixMs = lastFixMs_;
    snprintf(loc.utcTime, sizeof(loc.utcTime), "NO_FIX");
#endif
    return loc;
}

bool GpsProvider::parseNmeaSentence(const char* sentence, uint32_t nowMs) {
    if (!verifyNmeaChecksum(sentence)) {
        return false;
    }

    char copy[128];
    snprintf(copy, sizeof(copy), "%s", sentence);

    char* fields[20];
    int n = splitFields(copy, fields, 20);
    if (n < 6) return false;

    const char* talkerType = fields[0];
    const bool isRMC = (strcmp(talkerType, "$GPRMC") == 0 || strcmp(talkerType, "$GNRMC") == 0);
    const bool isGGA = (strcmp(talkerType, "$GPGGA") == 0 || strcmp(talkerType, "$GNGGA") == 0);

    if (isRMC && n >= 7) {
        // $GPRMC,hhmmss.ss,A,llll.ll,a,yyyyy.yy,a,...
        if (fields[2][0] != 'A') {
            return false;
        }
        double lat = nmeaCoordToDecimal(fields[3], fields[4][0]);
        double lon = nmeaCoordToDecimal(fields[5], fields[6][0]);
        if (lat == 0.0 && lon == 0.0) return false;

        lastLat_ = lat;
        lastLon_ = lon;
        hasFix_ = true;
        lastFixMs_ = nowMs;

        if (strlen(fields[1]) >= 6) {
            snprintf(utcTime_, sizeof(utcTime_), "%.2s:%.2s:%.2s",
                     fields[1], fields[1] + 2, fields[1] + 4);
        }
        return true;
    }

    if (isGGA && n >= 7) {
        // $GPGGA,hhmmss.ss,llll.ll,a,yyyyy.yy,a,fixQuality,...
        int quality = atoi(fields[6]);
        if (quality <= 0) {
            return false;
        }
        double lat = nmeaCoordToDecimal(fields[2], fields[3][0]);
        double lon = nmeaCoordToDecimal(fields[4], fields[5][0]);
        if (lat == 0.0 && lon == 0.0) return false;

        lastLat_ = lat;
        lastLon_ = lon;
        hasFix_ = true;
        lastFixMs_ = nowMs;

        if (strlen(fields[1]) >= 6) {
            snprintf(utcTime_, sizeof(utcTime_), "%.2s:%.2s:%.2s",
                     fields[1], fields[1] + 2, fields[1] + 4);
        }
        return true;
    }

    return false;
}

double GpsProvider::nmeaCoordToDecimal(const char* coord, char hemi) {
    if (!coord || coord[0] == '\0') return 0.0;
    double raw = atof(coord);
    if (raw <= 0.0) return 0.0;

    int degrees = static_cast<int>(raw / 100.0);
    double minutes = raw - (degrees * 100.0);
    double decimal = degrees + (minutes / 60.0);

    if (hemi == 'S' || hemi == 'W') {
        decimal = -decimal;
    }
    return decimal;
}
