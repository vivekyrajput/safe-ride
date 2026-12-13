#include <cassert>
#include <cmath>
#include <cstdio>
#include <cstring>

#include "../firmware/safe_ride/config.h"
#include "../firmware/safe_ride/mpu_provider.h"
#include "../firmware/safe_ride/accident_detector.h"
#include "../firmware/safe_ride/gps_provider.h"

static void runFrames(MpuProvider& mpu,
                      AccidentDetector& det,
                      int count,
                      uint32_t& nowMs,
                      DetectorEvent* lastNonNoneOut = nullptr) {
    MpuReading r{};
    for (int i = 0; i < count; ++i) {
        assert(mpu.read(r));
        DetectorEvent ev = det.update(r, nowMs);
        if (ev != DETECTOR_EVENT_NONE && lastNonNoneOut != nullptr) {
            *lastNonNoneOut = ev;
        }
        nowMs += SENSOR_SAMPLE_INTERVAL_MS;
    }
}

int main() {
    // 1. Test Normal Driving stays in MONITORING
    {
        MpuProvider mpu;
        AccidentDetector det;
        assert(mpu.begin());
        assert(mpu.isMockMode());
        uint32_t t = 1000;
        DetectorEvent ev = DETECTOR_EVENT_NONE;
        runFrames(mpu, det, 20, t, &ev);
        assert(ev == DETECTOR_EVENT_NONE);
        assert(det.state() == STATE_MONITORING);
    }

    // 2. Test Hard Brake (false alarm) does NOT trigger alert
    {
        MpuProvider mpu;
        AccidentDetector det;
        assert(mpu.begin());
        mpu.triggerMockScenario(MOCK_HARD_BRAKE);
        uint32_t t = 1000;
        DetectorEvent ev = DETECTOR_EVENT_NONE;
        runFrames(mpu, det, 20, t, &ev);
        assert(ev == DETECTOR_EVENT_NONE);
        assert(det.state() == STATE_MONITORING);
    }

    // 3. Test Pothole (false alarm) triggers SUSPECTED then gets REJECTED
    {
        MpuProvider mpu;
        AccidentDetector det;
        assert(mpu.begin());
        mpu.triggerMockScenario(MOCK_POTHOLE);
        uint32_t t = 1000;
        DetectorEvent ev = DETECTOR_EVENT_NONE;
        runFrames(mpu, det, 25, t, &ev);
        assert(ev == DETECTOR_EVENT_VERIFICATION_REJECTED);
        assert(det.state() == STATE_MONITORING);
    }

    // 4. Test Hardcoded Accident Impact -> Countdown -> User Cancel
    {
        MpuProvider mpu;
        AccidentDetector det;
        assert(mpu.begin());
        mpu.triggerMockScenario(MOCK_ACCIDENT_IMPACT);
        uint32_t t = 1000;
        DetectorEvent ev = DETECTOR_EVENT_NONE;
        runFrames(mpu, det, 10, t, &ev);
        assert(ev == DETECTOR_EVENT_COUNTDOWN_STARTED);
        assert(det.state() == STATE_COUNTDOWN);

        DetectorEvent cancelEv = det.pressCancel(t);
        assert(cancelEv == DETECTOR_EVENT_ALERT_CANCELLED);
        assert(det.state() == STATE_MONITORING);
    }

    // 5. Test Hardcoded Accident Impact -> Countdown Expiry -> ALERT_SENT
    {
        MpuProvider mpu;
        AccidentDetector det;
        assert(mpu.begin());
        mpu.triggerMockScenario(MOCK_ACCIDENT_IMPACT);
        uint32_t t = 1000;
        DetectorEvent ev = DETECTOR_EVENT_NONE;
        // Run enough frames (~12s) for verification + 10s countdown expiry
        runFrames(mpu, det, 120, t, &ev);
        assert(ev == DETECTOR_EVENT_ALERT_TRIGGERED);
        assert(det.state() == STATE_ALERT_SENT);
        assert(det.peakAccelG() >= 4.0f);
        assert(det.peakGyroDps() >= 250.0f);
    }

    // 6. Test Manual SOS works in MONITORING and COUNTDOWN
    {
        AccidentDetector det;
        assert(det.state() == STATE_MONITORING);
        assert(det.pressSos(500) == DETECTOR_EVENT_SOS_TRIGGERED);
        assert(det.state() == STATE_ALERT_SENT);
        assert(det.isSosAlert());
        det.resetToMonitoring();
        assert(det.state() == STATE_MONITORING);
    }

    // 7. Test GPS NMEA parser ($GPRMC) and real no-fix behavior
    {
        GpsProvider gps;
        gps.begin();
        GpsLocation fb = gps.currentLocation(1000);
        assert(!fb.hasFix);
        assert(!fb.isFallback);

        const char* rmc = "$GPRMC,123519,A,4807.038,N,01131.000,E,022.4,084.4,230394,003.1,W*6A\r\n";
        for (size_t i = 0; i < strlen(rmc); ++i) {
            gps.feedChar(rmc[i], 2000);
        }
        GpsLocation fix = gps.currentLocation(2500);
        assert(fix.hasFix);
        assert(!fix.isFallback);
        assert(std::fabs(fix.latitude - 48.1173) < 0.001);
        assert(std::fabs(fix.longitude - 11.516667) < 0.001);
        assert(strcmp(fix.utcTime, "12:35:19") == 0);
    }

    // 8. Test Remote Custom 6-Axis MPU Injection
    {
        MpuProvider mpu;
        AccidentDetector det;
        assert(mpu.begin());
        mpu.setCustomMockReading(3.4f, -1.5f, 1.2f, 200.0f, 140.0f, -80.0f, 10);
        uint32_t t = 1000;
        DetectorEvent ev = DETECTOR_EVENT_NONE;
        runFrames(mpu, det, 6, t, &ev);
        assert(ev == DETECTOR_EVENT_COUNTDOWN_STARTED);
        assert(det.state() == STATE_COUNTDOWN);

        mpu.clearCustomMockReading();
        MpuReading norm{};
        assert(mpu.read(norm));
        assert(norm.accelMag < 1.2f);
    }

    std::printf("ALL SAFE-RIDE C++ FIRMWARE LOGIC TESTS PASSED!\n");
    return 0;
}
