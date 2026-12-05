/*
 * IoT Smart Drainage Monitoring System — Upgraded Firmware
 * Target: Arduino Nano (ATmega328P) + HC-SR04 + Green/Red LEDs + Buzzer
 *
 * Pinout (unchanged from original prototype):
 *   HC-SR04 TRIG : D2
 *   HC-SR04 ECHO : D4
 *   Green LED    : D6
 *   Red LED      : D7
 *   Buzzer       : D8
 *   USB Serial   : 9600 baud, 8N1, LF-delimited JSON
 */

#include <math.h>
#include <stdlib.h>
#include <string.h>

const int trigPin = 2;
const int echoPin = 4;

const int redLED = 7;
const int greenLED = 6;
const int buzzer = 8;

const char* FW_VERSION = "1.0.0";

// Timing constants (non-blocking millis scheduling)
const unsigned long PING_INTERVAL_MS = 70UL;      // >= 60 ms to avoid stray echoes
const unsigned long REPORT_INTERVAL_MS = 200UL;   // 5 Hz serial JSON reporting
const unsigned long WATCH_BLINK_MS = 500UL;       // Red slow blink in WATCH
const unsigned long CRITICAL_BLINK_MS = 150UL;    // Red + buzzer fast pulse in CRITICAL
const unsigned long FAULT_BLINK_MS = 250UL;       // Red/Green alternating in SENSOR FAULT

// Valid HC-SR04 operating bounds
const float MIN_VALID_CM = 2.0f;
const float MAX_VALID_CM = 400.0f;
const unsigned long ECHO_TIMEOUT_US = 30000UL;
const uint8_t MEDIAN_WINDOW = 5;
const uint8_t INVALID_DEBOUNCE_COUNT = 3;

// Configurable thresholds (updated via SET,<watch_cm>,<critical_cm>)
float watchCm = 12.0f;
float criticalCm = 5.0f;
const float HYSTERESIS_CM = 0.5f;

enum LevelState {
  LEVEL_UNKNOWN = 0,
  LEVEL_SAFE = 1,
  LEVEL_WATCH = 2,
  LEVEL_CRITICAL = 3
};

LevelState currentLevel = LEVEL_UNKNOWN;
LevelState lastValidLevel = LEVEL_UNKNOWN;

// Rolling median buffer for valid distance samples
float sampleBuf[MEDIAN_WINDOW];
uint8_t sampleCount = 0;
uint8_t sampleIdx = 0;
uint8_t consecutiveInvalid = 0;
bool hasValidMedian = false;
float latestMedianCm = 0.0f;

// Scheduling & sequence state
unsigned long lastPingMs = 0;
unsigned long lastReportMs = 0;
unsigned long lastBlinkMs = 0;
bool blinkPhase = false;
bool buzzerActive = false;
unsigned long seqCounter = 0;

// Non-blocking serial command buffer
const uint8_t CMD_BUF_SIZE = 64;
char cmdBuf[CMD_BUF_SIZE];
uint8_t cmdIdx = 0;
bool cmdOverflow = false;

const char* levelToString(LevelState state) {
  switch (state) {
    case LEVEL_SAFE:
      return "SAFE";
    case LEVEL_WATCH:
      return "WATCH";
    case LEVEL_CRITICAL:
      return "CRITICAL";
    default:
      return "UNKNOWN";
  }
}

void printThresholdFloat(float val) {
  float scaled = val * 10.0f;
  float rounded = (float)((long)(scaled + (scaled >= 0.0f ? 0.5f : -0.5f)));
  if (fabs(scaled - rounded) < 0.05f) {
    Serial.print(val, 1);
  } else {
    Serial.print(val, 2);
  }
}

void sendHello() {
  Serial.print("{\"type\":\"hello\",\"fw\":\"");
  Serial.print(FW_VERSION);
  Serial.print("\",\"watch_cm\":");
  printThresholdFloat(watchCm);
  Serial.print(",\"critical_cm\":");
  printThresholdFloat(criticalCm);
  Serial.println("}");
}

void sendAck() {
  Serial.print("{\"type\":\"ack\",\"watch_cm\":");
  printThresholdFloat(watchCm);
  Serial.print(",\"critical_cm\":");
  printThresholdFloat(criticalCm);
  Serial.println("}");
}

void sendError(const char* reason) {
  Serial.print("{\"type\":\"err\",\"reason\":\"");
  Serial.print(reason);
  Serial.println("\"}");
}

void sendReading() {
  Serial.print("{\"type\":\"reading\",\"distance_cm\":");
  if (hasValidMedian && currentLevel != LEVEL_UNKNOWN) {
    Serial.print(latestMedianCm, 1);
  } else {
    Serial.print("null");
  }
  Serial.print(",\"level\":\"");
  Serial.print(levelToString(currentLevel));
  Serial.print("\",\"valid\":");
  Serial.print((hasValidMedian && currentLevel != LEVEL_UNKNOWN) ? "true" : "false");
  Serial.print(",\"seq\":");
  Serial.print(seqCounter);
  Serial.println("}");
  seqCounter++;
}

float computeMedian() {
  float sorted[MEDIAN_WINDOW];
  for (uint8_t i = 0; i < sampleCount; i++) {
    sorted[i] = sampleBuf[i];
  }
  for (uint8_t i = 1; i < sampleCount; i++) {
    float key = sorted[i];
    int j = (int)i - 1;
    while (j >= 0 && sorted[j] > key) {
      sorted[j + 1] = sorted[j];
      j--;
    }
    sorted[j + 1] = key;
  }
  if (sampleCount % 2 == 1) {
    return sorted[sampleCount / 2];
  }
  return (sorted[(sampleCount / 2) - 1] + sorted[sampleCount / 2]) * 0.5f;
}

LevelState classifyWithHysteresis(float distanceCm, LevelState prevValid) {
  float h = HYSTERESIS_CM;
  float gap = watchCm - criticalCm;
  if (gap <= h) {
    h = gap * 0.4f;
  }

  if (prevValid == LEVEL_CRITICAL) {
    if (distanceCm < criticalCm + h) {
      return LEVEL_CRITICAL;
    }
    if (distanceCm < watchCm) {
      return LEVEL_WATCH;
    }
    return LEVEL_SAFE;
  }

  if (prevValid == LEVEL_WATCH) {
    if (distanceCm < criticalCm) {
      return LEVEL_CRITICAL;
    }
    if (distanceCm < watchCm + h) {
      return LEVEL_WATCH;
    }
    return LEVEL_SAFE;
  }

  // From SAFE or UNKNOWN: transition downward at exact thresholds
  if (distanceCm < criticalCm) {
    return LEVEL_CRITICAL;
  }
  if (distanceCm < watchCm) {
    return LEVEL_WATCH;
  }
  return LEVEL_SAFE;
}

void sampleUltrasonic() {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  unsigned long duration = pulseIn(echoPin, HIGH, ECHO_TIMEOUT_US);
  bool sampleOk = false;
  float distance = 0.0f;

  if (duration > 0) {
    distance = (float)duration * 0.0343f * 0.5f;
    if (distance >= MIN_VALID_CM && distance <= MAX_VALID_CM) {
      sampleOk = true;
    }
  }

  if (sampleOk) {
    consecutiveInvalid = 0;
    sampleBuf[sampleIdx] = distance;
    sampleIdx = (sampleIdx + 1) % MEDIAN_WINDOW;
    if (sampleCount < MEDIAN_WINDOW) {
      sampleCount++;
    }

    latestMedianCm = computeMedian();
    hasValidMedian = true;

    LevelState nextLevel = classifyWithHysteresis(latestMedianCm, lastValidLevel);
    currentLevel = nextLevel;
    lastValidLevel = nextLevel;
  } else {
    if (consecutiveInvalid < 255) {
      consecutiveInvalid++;
    }
    if (consecutiveInvalid >= INVALID_DEBOUNCE_COUNT) {
      hasValidMedian = false;
      sampleCount = 0;
      sampleIdx = 0;
      currentLevel = LEVEL_UNKNOWN;
      // Preserve lastValidLevel so CRITICAL alarm remains latched if echo is lost
    }
  }
}

void setBuzzer(bool on) {
  if (on && !buzzerActive) {
    tone(buzzer, 1000);
    buzzerActive = true;
  } else if (!on && buzzerActive) {
    noTone(buzzer);
    buzzerActive = false;
  }
}

void updateIndicators(unsigned long nowMs) {
  // Latch CRITICAL alarm even if echo is lost while in CRITICAL state
  bool alarmLatchedCritical = (currentLevel == LEVEL_CRITICAL) ||
                              (currentLevel == LEVEL_UNKNOWN && lastValidLevel == LEVEL_CRITICAL);

  if (alarmLatchedCritical) {
    digitalWrite(greenLED, LOW);
    if (nowMs - lastBlinkMs >= CRITICAL_BLINK_MS) {
      lastBlinkMs = nowMs;
      blinkPhase = !blinkPhase;
    }
    digitalWrite(redLED, blinkPhase ? HIGH : LOW);
    setBuzzer(blinkPhase);
    return;
  }

  if (currentLevel == LEVEL_UNKNOWN) {
    // Sensor fault in non-critical state: alternating red / green, buzzer silent
    setBuzzer(false);
    if (nowMs - lastBlinkMs >= FAULT_BLINK_MS) {
      lastBlinkMs = nowMs;
      blinkPhase = !blinkPhase;
    }
    digitalWrite(redLED, blinkPhase ? HIGH : LOW);
    digitalWrite(greenLED, blinkPhase ? LOW : HIGH);
    return;
  }

  if (currentLevel == LEVEL_WATCH) {
    // WATCH: green solid, red blinking slowly, buzzer silent
    setBuzzer(false);
    digitalWrite(greenLED, HIGH);
    if (nowMs - lastBlinkMs >= WATCH_BLINK_MS) {
      lastBlinkMs = nowMs;
      blinkPhase = !blinkPhase;
    }
    digitalWrite(redLED, blinkPhase ? HIGH : LOW);
    return;
  }

  // SAFE: green solid, red off, buzzer silent
  setBuzzer(false);
  digitalWrite(greenLED, HIGH);
  digitalWrite(redLED, LOW);
}

bool parseFloatStrict(const char* str, float* outVal) {
  if (str == NULL) {
    return false;
  }
  while (*str == ' ' || *str == '\t') {
    str++;
  }
  if (*str == '\0') {
    return false;
  }
  char* endPtr = NULL;
  double parsed = strtod(str, &endPtr);
  if (endPtr == str) {
    return false;
  }
  while (*endPtr == ' ' || *endPtr == '\t') {
    endPtr++;
  }
  if (*endPtr != '\0') {
    return false;
  }
  if (isnan(parsed) || isinf(parsed)) {
    return false;
  }
  *outVal = (float)parsed;
  return true;
}

void handleSerialCommand(char* line) {
  // Trim trailing whitespace
  size_t len = strlen(line);
  while (len > 0 && (line[len - 1] == ' ' || line[len - 1] == '\t' || line[len - 1] == '\r')) {
    line[--len] = '\0';
  }
  if (len == 0) {
    return;
  }

  if (strncmp(line, "SET,", 4) != 0) {
    sendError("unknown_command");
    return;
  }

  char* firstVal = line + 4;
  char* comma = strchr(firstVal, ',');
  if (comma == NULL) {
    sendError("invalid_format");
    return;
  }

  *comma = '\0';
  char* secondVal = comma + 1;

  float newWatch = 0.0f;
  float newCrit = 0.0f;
  if (!parseFloatStrict(firstVal, &newWatch) || !parseFloatStrict(secondVal, &newCrit)) {
    sendError("invalid_number");
    return;
  }

  if (newCrit < MIN_VALID_CM || newWatch > MAX_VALID_CM || newWatch <= newCrit) {
    sendError("invalid_thresholds");
    return;
  }

  watchCm = newWatch;
  criticalCm = newCrit;

  if (hasValidMedian) {
    LevelState nextLevel = classifyWithHysteresis(latestMedianCm, LEVEL_UNKNOWN);
    currentLevel = nextLevel;
    lastValidLevel = nextLevel;
  }

  sendAck();
}

void pollSerialCommands() {
  while (Serial.available() > 0) {
    char c = (char)Serial.read();
    if (c == '\r') {
      continue;
    }
    if (c == '\n') {
      if (cmdOverflow) {
        cmdOverflow = false;
        cmdIdx = 0;
        sendError("line_too_long");
      } else {
        cmdBuf[cmdIdx] = '\0';
        handleSerialCommand(cmdBuf);
        cmdIdx = 0;
      }
    } else {
      if (cmdIdx < CMD_BUF_SIZE - 1) {
        cmdBuf[cmdIdx++] = c;
      } else {
        cmdOverflow = true;
      }
    }
  }
}

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  pinMode(redLED, OUTPUT);
  pinMode(greenLED, OUTPUT);
  pinMode(buzzer, OUTPUT);

  digitalWrite(trigPin, LOW);
  digitalWrite(redLED, LOW);
  digitalWrite(greenLED, LOW);
  noTone(buzzer);

  Serial.begin(9600);
  delay(50);
  sendHello();

  unsigned long now = millis();
  lastPingMs = now - PING_INTERVAL_MS;
  lastReportMs = now;
  lastBlinkMs = now;
}

void loop() {
  unsigned long now = millis();

  pollSerialCommands();

  if (now - lastPingMs >= PING_INTERVAL_MS) {
    lastPingMs = now;
    sampleUltrasonic();
  }

  updateIndicators(now);

  if (now - lastReportMs >= REPORT_INTERVAL_MS) {
    lastReportMs = now;
    sendReading();
  }
}
