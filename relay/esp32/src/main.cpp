// BLE Lab ESP32 node: BLE central bridge to the BLE Lab relay over WiFi (outbound secure websocket).
// Own devices only. No inbound ports. No scanning of other hosts. No encryption bypass.
// Writes: allowed only for the one allow-listed target, only after the owner presses the ARM (BOOT) button,
// and each button press permits exactly ONE write within 30 s.
#include <Arduino.h>
#include <WiFi.h>
#include <WebSocketsClient.h>
#include <ArduinoJson.h>
#include <NimBLEDevice.h>
#include <Preferences.h>

#ifndef ARM_PIN
#define ARM_PIN 0
#endif
#ifndef LED_PIN
#define LED_PIN 2
#endif

static Preferences prefs;
static WebSocketsClient ws;
static String wifiSsid, wifiPass, relayHost, sid, key, nodeId, targetMac;
static bool wsUp = false;
static unsigned long armUntil = 0;      // millis() deadline for ONE write
static bool advWatch = false;
static NimBLEClient* client = nullptr;
static NimBLEAddress targetAddr;
static bool haveTargetAddr = false;
static String pending;                  // one queued op (JSON text), handled in loop()

// ---------- helpers ----------
static String toHex(const uint8_t* d, size_t n) {
  String s; s.reserve(n * 3);
  for (size_t i = 0; i < n; i++) { char b[4]; snprintf(b, sizeof b, "%02x", d[i]); if (i) s += ' '; s += b; }
  return s;
}
static String toAscii(const uint8_t* d, size_t n) {
  String s; for (size_t i = 0; i < n; i++) s += (d[i] >= 32 && d[i] < 127) ? (char)d[i] : '.'; return s;
}
static bool sameMac(const String& a, const String& b) { String x = a, y = b; x.toLowerCase(); y.toLowerCase(); return x == y && x.length() > 0; }
static void sendJson(JsonDocument& d) { if (!wsUp) return; d["t"] = (uint64_t)millis(); String o; serializeJson(d, o); ws.sendTXT(o); }
static void frame(const char* k, const String& msg) { JsonDocument d; d["k"] = k; d["msg"] = msg; sendJson(d); }
static void ev(const String& m) { JsonDocument d; d["k"] = "evt"; d["ev"] = m; sendJson(d); }
static void ack(const char* id, const char* op, const char* refused = nullptr) {
  JsonDocument d; d["k"] = "ack"; d["id"] = id; d["op"] = op; if (refused) d["refused"] = refused; sendJson(d);
}
static void sendArm(bool on) { JsonDocument d; d["k"] = "arm"; d["on"] = on; d["dev"] = targetMac; sendJson(d); }
static void led(bool on) { digitalWrite(LED_PIN, on ? HIGH : LOW); }

// ---------- config over USB serial (stored in flash, never sent anywhere) ----------
static void loadCfg() {
  prefs.begin("blelab", true);
  wifiSsid = prefs.getString("ssid", ""); wifiPass = prefs.getString("pass", "");
  relayHost = prefs.getString("host", "ble-relay.onrender.com");
  sid = prefs.getString("sid", ""); key = prefs.getString("key", "");
  nodeId = prefs.getString("node", "esp1"); targetMac = prefs.getString("target", "");
  prefs.end();
}
static void saveKV(const char* k, const String& v) { prefs.begin("blelab", false); prefs.putString(k, v); prefs.end(); }
static void showCfg() {
  Serial.printf("ssid=%s pass=%s host=%s node=%s sid=%s key=%s target=%s\n", wifiSsid.c_str(), wifiPass.length() ? "(set)" : "(empty)",
                relayHost.c_str(), nodeId.c_str(), sid.c_str(), key.length() ? "(set)" : "(empty)", targetMac.c_str());
}
static void serialCmd(String l) {
  l.trim(); if (!l.length()) return;
  int sp = l.indexOf(' '); String c = sp < 0 ? l : l.substring(0, sp), a = sp < 0 ? "" : l.substring(sp + 1); a.trim();
  if (c == "wifi") { int s2 = a.indexOf(' '); wifiSsid = s2 < 0 ? a : a.substring(0, s2); wifiPass = s2 < 0 ? "" : a.substring(s2 + 1); saveKV("ssid", wifiSsid); saveKV("pass", wifiPass); }
  else if (c == "host") { relayHost = a; saveKV("host", a); }
  else if (c == "pair") { int s2 = a.indexOf(' '); if (s2 > 0) { sid = a.substring(0, s2); key = a.substring(s2 + 1); key.trim(); saveKV("sid", sid); saveKV("key", key); } }
  else if (c == "target") { targetMac = a; targetMac.toLowerCase(); saveKV("target", targetMac); }
  else if (c == "node") { nodeId = a; saveKV("node", a); }
  else if (c == "show") {}
  else if (c == "restart") { ESP.restart(); }
  else { Serial.println("commands: wifi SSID PASS | host H | pair SID KEY | target AA:BB:CC:DD:EE:FF | node NAME | show | restart"); }
  showCfg();
}

// ---------- BLE ----------
class AdvCb : public NimBLEAdvertisedDeviceCallbacks {
  void onResult(NimBLEAdvertisedDevice* d) override {
    String name = d->getName().c_str();
    bool fcs = name.startsWith("FCS") || d->isAdvertisingService(NimBLEUUID((uint16_t)0xFEE7));
    String mac = d->getAddress().toString().c_str();
    bool isTarget = sameMac(mac, targetMac);
    if (!fcs && !isTarget) return;               // only relevant devices are reported
    if (isTarget) { targetAddr = d->getAddress(); haveTargetAddr = true; }
    JsonDocument j; j["k"] = "adv"; j["mac"] = mac; j["name"] = name; j["rssi"] = d->getRSSI(); j["target"] = isTarget;
    std::string m = d->getManufacturerData();
    if (m.size()) j["mfg"] = toHex((const uint8_t*)m.data(), m.size());
    for (size_t i = 0; i < d->getServiceDataCount(); i++) {
      std::string sd = d->getServiceData(i);
      j["svc"][d->getServiceDataUUID(i).toString().c_str()] = toHex((const uint8_t*)sd.data(), sd.size());
    }
    sendJson(j);
  }
};
static AdvCb advCb;

static void onNotify(NimBLERemoteCharacteristic* c, uint8_t* d, size_t n, bool) {
  JsonDocument j; j["k"] = "rx"; j["chr"] = c->getUUID().toString().c_str(); j["len"] = n; j["hex"] = toHex(d, n); j["asc"] = toAscii(d, n); sendJson(j);
}
static void scanFor(uint32_t secs) {
  NimBLEScan* sc = NimBLEDevice::getScan();
  sc->setAdvertisedDeviceCallbacks(&advCb, true);
  sc->setActiveScan(true); sc->setInterval(100); sc->setWindow(99);
  sc->start(secs, false); sc->clearResults();
}
static bool ensureConnected() {
  if (client && client->isConnected()) return true;
  if (!targetMac.length()) { ev("no target MAC configured on the node"); return false; }
  if (!haveTargetAddr) { ev("target not seen yet, scanning 6 s"); scanFor(6); }
  if (!haveTargetAddr) { ev("target not found"); return false; }
  if (!client) client = NimBLEDevice::createClient();
  if (!client->connect(targetAddr)) { frame("err", "connect failed"); return false; }
  JsonDocument g; g["k"] = "gatt"; JsonArray map = g["map"].to<JsonArray>();
  auto* svcs = client->getServices(true);
  if (svcs) for (auto* s : *svcs) {
    JsonObject so = map.add<JsonObject>(); so["uuid"] = s->getUUID().toString().c_str(); JsonArray cs = so["chars"].to<JsonArray>();
    auto* chs = s->getCharacteristics(true);
    if (chs) for (auto* c : *chs) {
      JsonObject co = cs.add<JsonObject>(); co["uuid"] = c->getUUID().toString().c_str(); JsonArray p = co["props"].to<JsonArray>();
      if (c->canRead()) p.add("read"); if (c->canWrite()) p.add("write"); if (c->canWriteNoResponse()) p.add("wnr");
      if (c->canNotify()) p.add("notify"); if (c->canIndicate()) p.add("indicate");
    }
  }
  sendJson(g); ev("connected to target"); return true;
}
static NimBLERemoteCharacteristic* findChar(const String& uuid) {
  if (!client || !client->isConnected()) return nullptr;
  auto* svcs = client->getServices(false); if (!svcs) return nullptr;
  String u = uuid; u.toLowerCase();
  for (auto* s : *svcs) { auto* chs = s->getCharacteristics(false); if (!chs) continue;
    for (auto* c : *chs) { String cu = c->getUUID().toString().c_str(); cu.toLowerCase(); if (cu == u || cu.indexOf(u) >= 0) return c; } }
  return nullptr;
}
static void listenAll() {
  auto* svcs = client->getServices(false); if (!svcs) return;
  for (auto* s : *svcs) { auto* chs = s->getCharacteristics(false); if (!chs) continue;
    for (auto* c : *chs) if (c->canNotify() || c->canIndicate()) { if (c->subscribe(true, onNotify)) ev(String("notify on ") + c->getUUID().toString().c_str()); } }
}
static void readAll() {
  auto* svcs = client->getServices(false); if (!svcs) return;
  for (auto* s : *svcs) { auto* chs = s->getCharacteristics(false); if (!chs) continue;
    for (auto* c : *chs) if (c->canRead()) { std::string v = c->readValue(); JsonDocument j; j["k"] = "read"; j["chr"] = c->getUUID().toString().c_str(); j["len"] = v.size(); j["hex"] = toHex((const uint8_t*)v.data(), v.size()); sendJson(j); } }
}

// ---------- ops from the relay ----------
static void handleOp(const String& text) {
  JsonDocument m; if (deserializeJson(m, text)) return;
  String type = m["type"] | ""; String id = m["id"] | "";
  const char* I = id.c_str();
  if (type == "ping") { JsonDocument j; j["k"] = "ack"; j["id"] = id; j["op"] = "ping"; j["wifi_rssi"] = WiFi.RSSI(); j["ble_connected"] = client && client->isConnected(); j["target"] = targetMac; sendJson(j); }
  else if (type == "scan") { uint32_t s = m["secs"] | 5; if (s > 20) s = 20; scanFor(s); ack(I, "scan"); }
  else if (type == "advwatch") { advWatch = m["on"] | false; ack(I, "advwatch"); }
  else if (type == "connect") { ack(I, "connect", ensureConnected() ? nullptr : "connect failed"); if (client && client->isConnected()) { listenAll(); readAll(); } }
  else if (type == "list") { JsonDocument j; j["k"] = "ack"; j["id"] = id; j["op"] = "list"; j["connected"] = client && client->isConnected(); sendJson(j); }
  else if (type == "listenall") { if (ensureConnected()) listenAll(); ack(I, "listenall"); }
  else if (type == "readall") { if (ensureConnected()) readAll(); ack(I, "readall"); }
  else if (type == "listen" || type == "unlisten") { auto* c = findChar(m["chr"] | ""); if (c) c->subscribe(type == "listen", onNotify); ack(I, type.c_str(), c ? nullptr : "unknown characteristic"); }
  else if (type == "read") { auto* c = findChar(m["chr"] | ""); if (c && c->canRead()) { std::string v = c->readValue(); JsonDocument j; j["k"] = "read"; j["chr"] = c->getUUID().toString().c_str(); j["len"] = v.size(); j["hex"] = toHex((const uint8_t*)v.data(), v.size()); sendJson(j); } ack(I, "read", c ? nullptr : "unknown characteristic"); }
  else if (type == "disconnect") { if (client && client->isConnected()) client->disconnect(); ack(I, "disconnect"); }
  else if (type == "mark") { JsonDocument j; j["k"] = "mark"; j["msg"] = (const char*)(m["note"] | "MARK"); j["src"] = "operator"; sendJson(j); }
  else if (type == "write") {
    // guard: target allow-list, physical arm (one write per button press), size, characteristic must be writable
    if (!targetMac.length()) { ack(I, "write", "no allow-listed target"); return; }
    if (millis() > armUntil) { ack(I, "write", "not armed: press the ARM button on the node"); return; }
    if (!client || !client->isConnected()) { ack(I, "write", "not connected to the allow-listed target"); return; }
    auto* c = findChar(m["chr"] | ""); if (!c || !(c->canWrite() || c->canWriteNoResponse())) { ack(I, "write", "characteristic not writable or unknown"); return; }
    String hx = m["hex"] | ""; uint8_t buf[20]; size_t n = 0; bool bad = false;
    int pos = 0, L = hx.length();
    while (pos < L && !bad) {
      while (pos < L && hx[pos] == ' ') pos++;
      if (pos >= L) break;
      if (pos + 2 > L || n >= 20) { bad = true; break; }
      char* endp = nullptr; String tok = hx.substring(pos, pos + 2); long v = strtol(tok.c_str(), &endp, 16);
      if (!endp || *endp != 0) { bad = true; break; }
      buf[n++] = (uint8_t)v; pos += 2;
    }
    if (bad) n = 0;
    if (!n) { ack(I, "write", "bad hex"); return; }
    bool resp = String((const char*)(m["mode"] | "resp")) != "wnr";
    armUntil = 0; led(false); sendArm(false);                // consume the arm: exactly one write
    bool ok = c->writeValue(buf, n, resp);
    JsonDocument j; j["k"] = "tx"; j["id"] = id; j["chr"] = c->getUUID().toString().c_str(); j["hex"] = toHex(buf, n); j["len"] = n; j["result"] = ok ? "sent" : "error"; j["reason"] = (const char*)(m["reason"] | ""); sendJson(j);
  } else ack(I, type.c_str(), "unknown op");
}

static void onWs(WStype_t t, uint8_t* p, size_t len) {
  if (t == WStype_CONNECTED) { wsUp = true; JsonDocument h; h["k"] = "hello"; h["node"] = nodeId; h["target"] = targetMac; h["write"] = "armed by button, one write per press"; h["fw"] = "blelab-esp32-1"; sendJson(h); }
  else if (t == WStype_DISCONNECTED) { wsUp = false; armUntil = 0; led(false); }
  else if (t == WStype_TEXT) { if (pending.length() == 0) pending = String((const char*)p).substring(0, len); }
}

void setup() {
  Serial.begin(115200); pinMode(LED_PIN, OUTPUT); pinMode(ARM_PIN, INPUT_PULLUP); led(false);
  loadCfg(); Serial.println("\nBLE Lab ESP32 node. Own devices only."); showCfg(); Serial.println("type 'help' for config commands");
  NimBLEDevice::init("");
  if (wifiSsid.length()) WiFi.begin(wifiSsid.c_str(), wifiPass.c_str());
  ws.onEvent(onWs); ws.setReconnectInterval(3000); ws.enableHeartbeat(15000, 3000, 2);
}

static bool wsStarted = false;
void loop() {
  static String line; while (Serial.available()) { char ch = Serial.read(); if (ch == '\n') { serialCmd(line); line = ""; } else if (ch != '\r') line += ch; }
  if (WiFi.status() == WL_CONNECTED && sid.length() && key.length() && !wsStarted) {
    String path = "/ws?role=node&node=" + nodeId + "&sid=" + sid + "&key=" + key;
    ws.beginSSL(relayHost.c_str(), 443, path.c_str());   // TLS without certificate pinning in this version
    wsStarted = true;
  }
  if (wsStarted) ws.loop();
  static bool lastBtn = true; bool btn = digitalRead(ARM_PIN);
  if (lastBtn && !btn) { armUntil = millis() + 30000; led(true); sendArm(true); ev("ARMED by button: one write within 30 s"); }
  lastBtn = btn;
  if (armUntil && millis() > armUntil) { armUntil = 0; led(false); sendArm(false); }
  if (pending.length()) { String p = pending; pending = ""; handleOp(p); }
  if (advWatch && wsUp && !(client && client->isConnected())) { static unsigned long ls = 0; if (millis() - ls > 3000) { ls = millis(); scanFor(2); } }
}
