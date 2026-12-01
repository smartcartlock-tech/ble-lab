# BLE Lab architecture

Plain static site, no build. Classic scripts share one global scope, loaded in order by index.html.
Hosted by GitHub Pages from branch main. Development happens on branch dev only. main changes need Haim's approval.

Files and owners
- shell (frozen): index.html, js/app.js, js/core/registry.js, js/core/util.js
- Stream A (scan, identity, profile): js/core/ble.js (scan, connect, discover), js/ui/start.js, scan.js, dev.js, new js/core/identity.js
- Stream B (protocol analysis): js/core/analyze.js, js/ui/proto.js
- Stream C (command lab): js/ui/send.js, js/ui/cmp.js, new js/core/commands.js, js/core/sequences.js (writeChar in ble.js is C's, rest of ble.js is A's)
- Stream D (data, export, UX): js/core/store.js, export.js, js/ui/dash.js, listen.js, hist.js, exp.js, css/, PWA files

New files: add the <script> line in index.html in the section for your stream (one line, merge conflicts are trivial).
Tests: each stream ships a mock navigator.bluetooth test. Do not claim hardware results.
Limits: no MAC on iOS, chooser-based device selection, GATT services only for declared UUIDs, Safari has no Web Bluetooth (use Bluefy).
