#ifndef SAFE_RIDE_ACCIDENT_DETECTOR_H
#define SAFE_RIDE_ACCIDENT_DETECTOR_H

#include <stdint.h>
#include "mpu_provider.h"

enum DeviceState {
    STATE_MONITORING = 0,
    STATE_SUSPECTED = 1,
    STATE_COUNTDOWN = 2,
    STATE_ALERT_SENT = 3
};

enum DetectorEvent {
    DETECTOR_EVENT_NONE = 0,
    DETECTOR_EVENT_VERIFICATION_REJECTED = 1,
    DETECTOR_EVENT_COUNTDOWN_STARTED = 2,
    DETECTOR_EVENT_ALERT_CANCELLED = 3,
    DETECTOR_EVENT_ALERT_TRIGGERED = 4,
    DETECTOR_EVENT_SOS_TRIGGERED = 5
};

class AccidentDetector {
public:
    AccidentDetector();

    // Processes a sensor frame and advances timers. Returns any state-transition event.
    DetectorEvent update(const MpuReading& reading, uint32_t nowMs);

    // Cancels SUSPECTED or COUNTDOWN states and returns to MONITORING.
    DetectorEvent pressCancel(uint32_t nowMs);

    // Manual SOS bypasses detection/countdown and triggers ALERT_SENT from ANY state.
    DetectorEvent pressSos(uint32_t nowMs);

    // Resets ALERT_SENT back to MONITORING (e.g. after acknowledgment).
    void resetToMonitoring();

    DeviceState state() const;
    const char* stateName(bool wifiConnected = true) const;

    float peakAccelG() const;
    float peakGyroDps() const;
    uint32_t countdownRemainingMs(uint32_t nowMs) const;
    uint32_t alertEnteredMs() const;
    bool isSosAlert() const;

private:
    DeviceState state_;
    uint32_t windowStartMs_;
    uint32_t countdownStartMs_;
    uint32_t alertEnteredMs_;

    uint8_t accelHits_;
    uint8_t gyroHits_;
    float peakAccelG_;
    float peakGyroDps_;
    bool sosAlert_;

    void clearPeaks();
};

#endif  // SAFE_RIDE_ACCIDENT_DETECTOR_H
