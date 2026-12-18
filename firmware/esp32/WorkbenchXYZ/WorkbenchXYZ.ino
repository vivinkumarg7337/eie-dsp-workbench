// Three analog inputs, raw ADC counts. Adapt pins to your board.
constexpr int pins[] = {34, 35, 32};
constexpr uint32_t periodUs = 10000;
uint32_t sequence, nextSample;

void setup() {
  Serial.begin(115200);
  nextSample = micros();
}

void loop() {
  uint32_t now = micros();
  if ((int32_t)(now - nextSample) < 0) return;
  uint32_t missed = (now - nextSample) / periodUs;
  sequence += missed;
  nextSample += (missed + 1) * periodUs;
  int samples[3];
  for (int axis = 0; axis < 3; ++axis) samples[axis] = analogRead(pins[axis]);
  Serial.print(sequence++);
  Serial.print(',');
  Serial.print(now);
  for (int value : samples) {
    Serial.print(',');
    Serial.print(value);
  }
  Serial.println();
}
