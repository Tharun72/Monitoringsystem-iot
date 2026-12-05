const int trigPin = 2;
const int echoPin = 4;

const int redLED = 7;
const int greenLED = 6;
const int buzzer = 8;

const float blockDistance = 5.0;

void setup() {
  pinMode(trigPin, OUTPUT);
  pinMode(echoPin, INPUT);
  pinMode(redLED, OUTPUT);
  pinMode(greenLED, OUTPUT);
  pinMode(buzzer, OUTPUT);
  Serial.begin(9600);
}

void loop() {
  digitalWrite(trigPin, LOW);
  delayMicroseconds(2);
  digitalWrite(trigPin, HIGH);
  delayMicroseconds(10);
  digitalWrite(trigPin, LOW);

  unsigned long duration = pulseIn(echoPin, HIGH, 30000);

  if (duration == 0) {
    Serial.println("NO ECHO");
    digitalWrite(greenLED, LOW);
    digitalWrite(redLED, LOW);
    noTone(buzzer);
  }
  else {
    float distance = duration * 0.0343 / 2;
    Serial.print("Distance: ");
    Serial.print(distance, 1);
    Serial.println(" cm");

    if (distance < blockDistance) {
      digitalWrite(greenLED, LOW);
      digitalWrite(redLED, HIGH);
      tone(buzzer, 1000);
      delay(300);
      digitalWrite(redLED, LOW);
      noTone(buzzer);
      delay(300);
    }
    else {
      digitalWrite(redLED, LOW);
      noTone(buzzer);
      digitalWrite(greenLED, HIGH);
      delay(100);
    }
  }
}
