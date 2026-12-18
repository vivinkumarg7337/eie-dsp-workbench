// Classic ESP32 DevKit / WROOM-32. Acceleration in m/s^2, including gravity.
// Arduino libraries: PubSubClient and Adafruit MPU6050 (plus dependencies).
#include <WiFi.h>
#include <PubSubClient.h>
#include <Wire.h>
WiFiClient transport;
PubSubClient mqtt(transport);
const char *topic = "sensors/imu-1";
uint32_t lastAttempt;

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
  WiFi.begin("YOUR_WIFI_SSID", "YOUR_WIFI_PASSWORD");
  mqtt.setServer("YOUR_BROKER_HOST", 1883);
  Wire.begin(sdaPin, sclPin);
  while (!imu.begin(0x68, &Wire) && !imu.begin(0x69, &Wire)) {
    Serial.println("MPU6050 not found. Check power, ground, SDA and SCL.");
    delay(1000);
  }
  imu.setAccelerometerRange(MPU6050_RANGE_4_G);
  imu.setFilterBandwidth(MPU6050_BAND_21_HZ);
  nextUs = micros();
}

void loop() {
  if (WiFi.status() == WL_CONNECTED && !mqtt.connected() && millis()-lastAttempt >= 1000) {
    lastAttempt = millis();
    String name = "imu-" + WiFi.macAddress();
    mqtt.connect(name.c_str());
  }
  mqtt.loop();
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
    char packet[160];
    snprintf(packet,sizeof(packet),"%lu,%lu,%.5f,%.5f,%.5f,%.5f,%.5f,%.5f\n",
                  static_cast<unsigned long>(currentSequence),
                  static_cast<unsigned long>(now),
                  acceleration.acceleration.x, acceleration.acceleration.y,
                  acceleration.acceleration.z, gyro.gyro.x, gyro.gyro.y, gyro.gyro.z);
    if (mqtt.connected()) mqtt.publish(topic,packet,false);
  }
}
