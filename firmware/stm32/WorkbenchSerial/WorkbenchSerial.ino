// STM32 Arduino core. Select a board with USB CDC or ST-LINK virtual COM mapped to Serial.
constexpr auto sensorPin = A0;
constexpr uint32_t periodUs = 1000;  // Set the workbench to 1000 Hz.
uint32_t sequence = 0;
uint32_t nextSample;

void setup() {
  Serial.begin(460800);
  nextSample = micros();
}

void loop() {
  uint32_t now = micros();
  if ((int32_t)(now - nextSample) < 0) return;
  uint32_t missed = (now - nextSample) / periodUs;
  sequence += missed;
  nextSample += (missed + 1) * periodUs;
  int value = analogRead(sensorPin);
  Serial.print(sequence++);
  Serial.print(',');
  Serial.print(now);
  Serial.print(',');
  Serial.println(value);
}
