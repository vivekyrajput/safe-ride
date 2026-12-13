#ifndef SAFE_RIDE_MPU_PROVIDER_H
#define SAFE_RIDE_MPU_PROVIDER_H

#include <stdint.h>

enum MockScenario {
    MOCK_NORMAL = 0,
    MOCK_POTHOLE = 1,
    MOCK_HARD_BRAKE = 2,
    MOCK_ACCIDENT_IMPACT = 3
};

struct MpuReading {
    float ax;        // g
    float ay;        // g
    float az;        // g
    float gx;        // deg/s
    float gy;        // deg/s
    float gz;        // deg/s
    float accelMag;  // total acceleration magnitude (g)
    float gyroMag;   // total angular velocity magnitude (deg/s)
    bool isSimulated;
    bool valid;
};

class MpuProvider {
public:
    MpuProvider();

    // Initializes real MPU6050 over I2C when USE_MOCK_MPU is false,
    // or initializes hardcoded simulation profiles when USE_MOCK_MPU is true.
    bool begin();

    // Reads the next sensor frame (real or hardcoded depending on mode).
    bool read(MpuReading& out);

    // Injects a hardcoded scenario sequence (active only in mock mode).
    void triggerMockScenario(MockScenario scenario);

    // Injects custom X/Y/Z accelerometer & gyroscope readings (for remote MPU control).
    // holdFrames == 0xFFFF holds indefinitely until clearCustomMockReading() is called.
    void setCustomMockReading(float ax, float ay, float az,
                              float gx, float gy, float gz,
                              uint16_t holdFrames = 15);
    void clearCustomMockReading();

    MockScenario activeScenario() const;
    const char* activeScenarioName() const;
    bool isMockMode() const;

private:
    bool initialized_;
    MockScenario scenario_;
    uint16_t frameIndex_;
    uint32_t sampleTick_;
    uint16_t customFramesRemaining_;
    float customAx_, customAy_, customAz_;
    float customGx_, customGy_, customGz_;

    void readMock(MpuReading& out);
    bool readReal(MpuReading& out);
    static void computeMagnitudes(MpuReading& out);
};

#endif  // SAFE_RIDE_MPU_PROVIDER_H
