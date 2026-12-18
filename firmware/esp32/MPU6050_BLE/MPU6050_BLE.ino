// Classic ESP32 DevKit / WROOM-32. Acceleration in m/s^2, including gravity.
// ESP32 Arduino core BLE library + Adafruit MPU6050 / Unified Sensor.
// Little-endian uint32 sequence, uint32 micros, then six signed milli-unit int16s.
#include <BLEDevice.h>
#include <BLE2902.h>
#include <Wire.h>
constexpr char serviceId[]="ea540001-42b4-421d-9316-0300a2eb0100";
constexpr char dataId[]="ea540002-42b4-421d-9316-0300a2eb0100";
BLECharacteristic *measurement;
class ConnectionEvents: public BLEServerCallbacks {
  void onDisconnect(BLEServer *server) override { server->startAdvertising(); }
};
struct __attribute__((packed)) Sample { uint32_t seq, tick; int16_t values[6]; };
static_assert(sizeof(Sample)==20,"BLE packet size");

#include <Adafruit_MPU6050.h>
#include <Adafruit_Sensor.h>

Adafruit_MPU6050 imu;
constexpr int sdaPin = 21;
constexpr int sclPin = 22;
constexpr uint32_t periodUs = 10000;
uint32_t nextUs;
uint32_t sequence = 0;

void setup() {
  Serial.begin(115200);
  Wire.begin(sdaPin, sclPin);
  while (!imu.begin(0x68, &Wire) && !imu.begin(0x69, &Wire)) {
    Serial.println("MPU6050 not found. Check power, ground, SDA and SCL.");
    delay(1000);
  }
  imu.setAccelerometerRange(MPU6050_RANGE_2_G);
  imu.setFilterBandwidth(MPU6050_BAND_21_HZ);
  BLEDevice::init("EIE IMU");
  BLEServer *server=BLEDevice::createServer();
  server->setCallbacks(new ConnectionEvents());
  BLEService *service=server->createService(serviceId);
  measurement=service->createCharacteristic(dataId,BLECharacteristic::PROPERTY_NOTIFY);
  measurement->addDescriptor(new BLE2902());
  service->start();
  BLEDevice::getAdvertising()->addServiceUUID(serviceId);
  BLEDevice::startAdvertising();
  nextUs = micros();
}

void loop() {
  const uint32_t now = micros();
  if (static_cast<int32_t>(now - nextUs) < 0) {
    delay(1);
    return;
  }
  const uint32_t missed = (now - nextUs) / periodUs;
  sequence += missed;
  nextUs += (missed + 1) * periodUs;
  sensors_event_t acceleration, gyro, temperature;
  const uint32_t currentSequence = sequence++;
  if (imu.getEvent(&acceleration, &gyro, &temperature)) {
    Sample packet{currentSequence,now,{}};
    float axes[]={acceleration.acceleration.x, acceleration.acceleration.y, acceleration.acceleration.z,
                  gyro.gyro.x, gyro.gyro.y, gyro.gyro.z};
    for(int i=0;i<6;i++) packet.values[i]=lroundf(fmaxf(-32768,fminf(32767,axes[i]*1000)));
    measurement->setValue(reinterpret_cast<uint8_t*>(&packet),sizeof(packet));
    measurement->notify();
  }
}
