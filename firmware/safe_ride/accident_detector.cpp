#include "accident_detector.h"
#include "config.h"

AccidentDetector::AccidentDetector()
    : state_(STATE_MONITORING),
      windowStartMs_(0),
      countdownStartMs_(0),
      alertEnteredMs_(0),
      accelHits_(0),
      gyroHits_(0),
      peakAccelG_(0.0f),
      peakGyroDps_(0.0f),
      sosAlert_(false) {}

DetectorEvent AccidentDetector::update(const MpuReading& reading, uint32_t nowMs) {
    if (state_ == STATE_MONITORING) {
        if (!reading.valid) {
            return DETECTOR_EVENT_NONE;
        }

        // Stage 2: Threshold Checking
        const bool accelExceeded = (reading.accelMag >= ACCEL_IMPACT_THRESHOLD_G);
        const bool gyroExceeded = (reading.gyroMag >= GYRO_ROTATION_THRESHOLD_DPS);

        if (accelExceeded || gyroExceeded) {
            state_ = STATE_SUSPECTED;
            windowStartMs_ = nowMs;
            accelHits_ = accelExceeded ? 1 : 0;
            gyroHits_ = gyroExceeded ? 1 : 0;
            peakAccelG_ = reading.accelMag;
            peakGyroDps_ = reading.gyroMag;
            sosAlert_ = false;
        }
        return DETECTOR_EVENT_NONE;
    }

    if (state_ == STATE_SUSPECTED) {
        if (reading.valid) {
            if (reading.accelMag > peakAccelG_) peakAccelG_ = reading.accelMag;
            if (reading.gyroMag > peakGyroDps_) peakGyroDps_ = reading.gyroMag;

            if (reading.accelMag >= ACCEL_IMPACT_THRESHOLD_G && accelHits_ < 255) {
                accelHits_++;
            }
            if (reading.gyroMag >= GYRO_ROTATION_THRESHOLD_DPS && gyroHits_ < 255) {
                gyroHits_++;
            }
        }

        // Stage 3: Multi-sensor verification (accelerometer + gyroscope corroboration)
        if (accelHits_ >= VERIFICATION_MIN_ACCEL_HITS &&
            gyroHits_ >= VERIFICATION_MIN_GYRO_HITS) {
            state_ = STATE_COUNTDOWN;
            countdownStartMs_ = nowMs;
            return DETECTOR_EVENT_COUNTDOWN_STARTED;
        }

        // Verification window expired without multi-sensor confirmation -> false alarm
        if (nowMs - windowStartMs_ >= VERIFICATION_WINDOW_MS) {
            state_ = STATE_MONITORING;
            return DETECTOR_EVENT_VERIFICATION_REJECTED;
        }

        return DETECTOR_EVENT_NONE;
    }

    if (state_ == STATE_COUNTDOWN) {
        // Keep tracking peak values if motion continues during countdown
        if (reading.valid) {
            if (reading.accelMag > peakAccelG_) peakAccelG_ = reading.accelMag;
            if (reading.gyroMag > peakGyroDps_) peakGyroDps_ = reading.gyroMag;
        }

        // Stage 4 -> Stage 6: Countdown expired without cancellation
        if (nowMs - countdownStartMs_ >= COUNTDOWN_DURATION_MS) {
            state_ = STATE_ALERT_SENT;
            alertEnteredMs_ = nowMs;
            sosAlert_ = false;
            return DETECTOR_EVENT_ALERT_TRIGGERED;
        }
        return DETECTOR_EVENT_NONE;
    }

    // STATE_ALERT_SENT remains active until resetToMonitoring() or pressSos()
    return DETECTOR_EVENT_NONE;
}

DetectorEvent AccidentDetector::pressCancel(uint32_t nowMs) {
    (void)nowMs;
    if (state_ == STATE_SUSPECTED || state_ == STATE_COUNTDOWN) {
        state_ = STATE_MONITORING;
        return DETECTOR_EVENT_ALERT_CANCELLED;
    }
    return DETECTOR_EVENT_NONE;
}

DetectorEvent AccidentDetector::pressSos(uint32_t nowMs) {
    // Manual SOS works in ANY state and bypasses detection & countdown
    state_ = STATE_ALERT_SENT;
    alertEnteredMs_ = nowMs;
    sosAlert_ = true;
    return DETECTOR_EVENT_SOS_TRIGGERED;
}

void AccidentDetector::resetToMonitoring() {
    state_ = STATE_MONITORING;
    sosAlert_ = false;
    clearPeaks();
}

DeviceState AccidentDetector::state() const {
    return state_;
}

const char* AccidentDetector::stateName(bool wifiConnected) const {
    switch (state_) {
        case STATE_MONITORING:
            return wifiConnected ? "MONITORING" : "OFFLINE";
        case STATE_SUSPECTED:
            return "SUSPECTED";
        case STATE_COUNTDOWN:
            return "COUNTDOWN";
        case STATE_ALERT_SENT:
            return "ALERT_SENT";
        default:
            return "UNKNOWN";
    }
}

float AccidentDetector::peakAccelG() const {
    return peakAccelG_;
}

float AccidentDetector::peakGyroDps() const {
    return peakGyroDps_;
}

uint32_t AccidentDetector::countdownRemainingMs(uint32_t nowMs) const {
    if (state_ != STATE_COUNTDOWN) return 0;
    uint32_t elapsed = nowMs - countdownStartMs_;
    if (elapsed >= COUNTDOWN_DURATION_MS) return 0;
    return COUNTDOWN_DURATION_MS - elapsed;
}

uint32_t AccidentDetector::alertEnteredMs() const {
    return alertEnteredMs_;
}

bool AccidentDetector::isSosAlert() const {
    return sosAlert_;
}

void AccidentDetector::clearPeaks() {
    accelHits_ = 0;
    gyroHits_ = 0;
    peakAccelG_ = 0.0f;
    peakGyroDps_ = 0.0f;
}
