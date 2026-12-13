#include "mpu_provider.h"
#include "config.h"

#include <math.h>
#include <stddef.h>

#ifdef ARDUINO
#include <Arduino.h>
#include <Wire.h>
#endif

namespace {

struct RawSample {
    float ax, ay, az;
    float gx, gy, gz;
};

// Hardcoded normal driving vibration profile (~1.0g gravity on Z-axis)
const RawSample kNormalFrames[] = {
    {0.02f, -0.01f, 1.00f,  0.4f, -0.3f,  0.2f},
    {-0.03f, 0.02f, 1.02f, -0.5f,  0.4f, -0.1f},
    {0.01f,  0.03f, 0.99f,  0.2f,  0.1f,  0.3f},
    {0.04f, -0.02f, 1.01f, -0.3f, -0.2f,  0.4f},
    {-0.01f, 0.01f, 1.00f,  0.1f,  0.3f, -0.2f},
    {0.03f,  0.00f, 0.98f,  0.6f, -0.1f,  0.1f}
};
const size_t kNormalCount = sizeof(kNormalFrames) / sizeof(kNormalFrames[0]);

// Hardcoded pothole profile: brief vertical spike, minimal rotation (false alarm)
const RawSample kPotholeFrames[] = {
    {0.05f,  0.02f, 1.15f,   2.0f,  1.5f,  0.5f},
    {0.18f, -0.12f, 3.05f,  14.0f, -9.0f,  5.0f},  // Brief vertical jolt
    {-0.10f, 0.08f, 2.70f,  18.0f, 11.0f, -4.0f},  // Rebound
    {0.06f, -0.03f, 1.25f,   6.0f, -3.0f,  1.5f},
    {0.02f,  0.01f, 1.01f,   1.2f,  0.8f,  0.3f},
    {0.01f, -0.01f, 1.00f,   0.4f, -0.3f,  0.2f}
};
const size_t kPotholeCount = sizeof(kPotholeFrames) / sizeof(kPotholeFrames[0]);

// Hardcoded hard-braking profile: longitudinal deceleration, low rotation (false alarm)
const RawSample kHardBrakeFrames[] = {
    {-0.85f,  0.04f, 0.98f,  3.5f, -6.0f,  1.0f},
    {-1.75f,  0.08f, 1.02f,  5.0f, -12.0f, 2.0f},
    {-2.10f, -0.05f, 1.04f,  4.0f, -10.0f, 1.5f},
    {-1.45f,  0.03f, 1.00f,  2.5f,  -5.0f, 1.0f},
    {-0.55f,  0.01f, 0.99f,  1.0f,  -2.0f, 0.5f},
    { 0.02f,  0.00f, 1.00f,  0.3f,   0.2f, 0.1f}
};
const size_t kHardBrakeCount = sizeof(kHardBrakeFrames) / sizeof(kHardBrakeFrames[0]);

// Hardcoded verified accident impact + abnormal rotation/rollover profile
const RawSample kImpactFrames[] = {
    { 0.45f, -0.20f, 1.15f,   45.0f,  -25.0f,  15.0f},
    { 2.95f, -1.80f, 1.65f,  165.0f,  110.0f, -75.0f},  // Impact onset
    { 3.85f, -2.40f, 1.90f,  240.0f,  175.0f, -110.0f}, // Peak crash G + spin
    { 3.10f, -1.95f, 1.45f,  210.0f,  140.0f, -95.0f},  // Sustained multi-axis motion
    { 2.35f, -1.40f, 0.95f,  155.0f,  105.0f, -65.0f},
    { 1.65f, -0.85f, 0.70f,   95.0f,   65.0f, -35.0f},
    { 0.85f, -0.45f, 0.45f,   35.0f,   20.0f, -12.0f},
    { 0.72f, -0.35f, 0.59f,    4.0f,   -2.5f,   1.0f},  // Tilted resting state
    { 0.71f, -0.36f, 0.60f,    0.8f,   -0.5f,   0.3f},
    { 0.71f, -0.35f, 0.60f,    0.4f,   -0.2f,   0.1f}
};
const size_t kImpactCount = sizeof(kImpactFrames) / sizeof(kImpactFrames[0]);

#if !USE_MOCK_MPU && defined(ARDUINO)
constexpr uint8_t kMpu6050Addr = 0x68;
constexpr uint8_t kRegPwrMgmt1 = 0x6B;
constexpr uint8_t kRegAccelConfig = 0x1C;
constexpr uint8_t kRegGyroConfig = 0x1B;
constexpr uint8_t kRegAccelXoutH = 0x3B;
#endif

}  // namespace

MpuProvider::MpuProvider()
    : initialized_(false),
      scenario_(MOCK_NORMAL),
      frameIndex_(0),
      sampleTick_(0),
      customFramesRemaining_(0),
      customAx_(0.0f),
      customAy_(0.0f),
      customAz_(1.0f),
      customGx_(0.0f),
      customGy_(0.0f),
      customGz_(0.0f) {}

bool MpuProvider::begin() {
#if USE_MOCK_MPU
    // Skip I2C initialization completely so ESP32 never blocks on a missing MPU6050.
    initialized_ = true;
    scenario_ = MOCK_NORMAL;
    frameIndex_ = 0;
    sampleTick_ = 0;
    customFramesRemaining_ = 0;
    return true;
#elif defined(ARDUINO)
    Wire.begin(PIN_MPU_SDA, PIN_MPU_SCL);

    // Wake up MPU6050
    Wire.beginTransmission(kMpu6050Addr);
    Wire.write(kRegPwrMgmt1);
    Wire.write(0x00);
    if (Wire.endTransmission(true) != 0) {
        initialized_ = false;
        return false;
    }

    // Configure Accelerometer to +-8g (0x10 -> 4096 LSB/g)
    Wire.beginTransmission(kMpu6050Addr);
    Wire.write(kRegAccelConfig);
    Wire.write(0x10);
    Wire.endTransmission(true);

    // Configure Gyroscope to +-500 deg/s (0x08 -> 65.5 LSB/(deg/s))
    Wire.beginTransmission(kMpu6050Addr);
    Wire.write(kRegGyroConfig);
    Wire.write(0x08);
    Wire.endTransmission(true);

    initialized_ = true;
    return true;
#else
    initialized_ = true;
    return true;
#endif
}

bool MpuProvider::read(MpuReading& out) {
    if (!initialized_) {
        out.valid = false;
        return false;
    }

#if USE_MOCK_MPU
    readMock(out);
    return true;
#else
    return readReal(out);
#endif
}

void MpuProvider::triggerMockScenario(MockScenario scenario) {
    customFramesRemaining_ = 0;
    scenario_ = scenario;
    frameIndex_ = 0;
}

void MpuProvider::setCustomMockReading(float ax, float ay, float az,
                                       float gx, float gy, float gz,
                                       uint16_t holdFrames) {
    customAx_ = ax;
    customAy_ = ay;
    customAz_ = az;
    customGx_ = gx;
    customGy_ = gy;
    customGz_ = gz;
    customFramesRemaining_ = (holdFrames == 0) ? 1 : holdFrames;
}

void MpuProvider::clearCustomMockReading() {
    customFramesRemaining_ = 0;
    scenario_ = MOCK_NORMAL;
    frameIndex_ = 0;
}

MockScenario MpuProvider::activeScenario() const {
    return scenario_;
}

const char* MpuProvider::activeScenarioName() const {
    if (customFramesRemaining_ > 0) {
        return "REMOTE_CUSTOM";
    }
    switch (scenario_) {
        case MOCK_NORMAL:
            return "NORMAL";
        case MOCK_POTHOLE:
            return "POTHOLE";
        case MOCK_HARD_BRAKE:
            return "HARD_BRAKE";
        case MOCK_ACCIDENT_IMPACT:
            return "ACCIDENT_IMPACT";
        default:
            return "UNKNOWN";
    }
}

bool MpuProvider::isMockMode() const {
    return USE_MOCK_MPU;
}

void MpuProvider::readMock(MpuReading& out) {
    sampleTick_++;

    if (customFramesRemaining_ > 0) {
        float jitterA = 0.015f * sinf(sampleTick_ * 0.5f);
        float jitterG = 0.5f * cosf(sampleTick_ * 0.4f);
        out.ax = customAx_ + jitterA;
        out.ay = customAy_ - jitterA * 0.5f;
        out.az = customAz_ + jitterA * 0.5f;
        out.gx = customGx_ + jitterG;
        out.gy = customGy_ - jitterG * 0.5f;
        out.gz = customGz_ + jitterG * 0.3f;
        out.isSimulated = true;
        out.valid = true;
        computeMagnitudes(out);

        if (customFramesRemaining_ != 0xFFFF) {
            customFramesRemaining_--;
        }
        return;
    }

    const RawSample* frames = kNormalFrames;
    size_t count = kNormalCount;

    switch (scenario_) {
        case MOCK_POTHOLE:
            frames = kPotholeFrames;
            count = kPotholeCount;
            break;
        case MOCK_HARD_BRAKE:
            frames = kHardBrakeFrames;
            count = kHardBrakeCount;
            break;
        case MOCK_ACCIDENT_IMPACT:
            frames = kImpactFrames;
            count = kImpactCount;
            break;
        case MOCK_NORMAL:
        default:
            frames = kNormalFrames;
            count = kNormalCount;
            break;
    }

    const RawSample& sample = frames[frameIndex_];
    float jitterA = (scenario_ == MOCK_NORMAL) ? 0.025f * sinf(sampleTick_ * 0.45f) : 0.0f;
    float jitterG = (scenario_ == MOCK_NORMAL) ? 0.85f * cosf(sampleTick_ * 0.37f) : 0.0f;

    out.ax = sample.ax + jitterA;
    out.ay = sample.ay - jitterA * 0.6f;
    out.az = sample.az + jitterA * 0.8f;
    out.gx = sample.gx + jitterG;
    out.gy = sample.gy - jitterG * 0.5f;
    out.gz = sample.gz + jitterG * 0.3f;
    out.isSimulated = true;
    out.valid = true;
    computeMagnitudes(out);

    frameIndex_++;
    if (frameIndex_ >= count) {
        if (scenario_ != MOCK_NORMAL) {
            scenario_ = MOCK_NORMAL;
        }
        frameIndex_ = 0;
    }
}

bool MpuProvider::readReal(MpuReading& out) {
#if !USE_MOCK_MPU && defined(ARDUINO)
    Wire.beginTransmission(kMpu6050Addr);
    Wire.write(kRegAccelXoutH);
    if (Wire.endTransmission(false) != 0) {
        out.valid = false;
        return false;
    }

    const uint8_t bytesRead = Wire.requestFrom(kMpu6050Addr, (uint8_t)14, (uint8_t)true);
    if (bytesRead < 14) {
        out.valid = false;
        return false;
    }

    auto readInt16 = []() -> int16_t {
        uint8_t hi = Wire.read();
        uint8_t lo = Wire.read();
        return (int16_t)((hi << 8) | lo);
    };

    int16_t rawAx = readInt16();
    int16_t rawAy = readInt16();
    int16_t rawAz = readInt16();
    (void)readInt16();  // temperature ignored
    int16_t rawGx = readInt16();
    int16_t rawGy = readInt16();
    int16_t rawGz = readInt16();

    // Scale factors for +-8g (4096 LSB/g) and +-500 dps (65.5 LSB/dps)
    out.ax = rawAx / 4096.0f;
    out.ay = rawAy / 4096.0f;
    out.az = rawAz / 4096.0f;
    out.gx = rawGx / 65.5f;
    out.gy = rawGy / 65.5f;
    out.gz = rawGz / 65.5f;
    out.isSimulated = false;
    out.valid = true;
    computeMagnitudes(out);
    return true;
#else
    readMock(out);
    return true;
#endif
}

void MpuProvider::computeMagnitudes(MpuReading& out) {
    out.accelMag = sqrtf(out.ax * out.ax + out.ay * out.ay + out.az * out.az);
    out.gyroMag = sqrtf(out.gx * out.gx + out.gy * out.gy + out.gz * out.gz);
}
